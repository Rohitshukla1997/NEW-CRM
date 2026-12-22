import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  getMargBillModel,
  getMargCompanyModel,
  getMargLedgerModel,
  getMargReturnModel,
} from "@/models/MargErp";
import { getMargAccountModel } from "@/models/MargAccounting";
import { MargAccountingService, type JournalLineInput } from "@/lib/marg/accounting.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargGSTService } from "@/lib/marg/gst.service";
import { MargInventoryService } from "@/lib/marg/inventory.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  const data = await getMargReturnModel(conn).find(query).sort({ returnDate: -1, createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    if (!body.companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const returnType: "SALES_RETURN" | "PURCHASE_RETURN" =
      body.returnType === "PURCHASE_RETURN" ? "PURCHASE_RETURN" : "SALES_RETURN";
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      return NextResponse.json({ error: "At least one return item is required" }, { status: 400 });
    }

    const created = await MargPostingEngine.runInTransaction(conn, async (session) => {
      const Return = getMargReturnModel(conn);
      const Company = getMargCompanyModel(conn);
      const Ledger = getMargLedgerModel(conn);
      const Bill = getMargBillModel(conn);

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const company = await Company.findOne({ _id: body.companyId, tenantId: guard.user.tenantId }).session(session ?? null).lean();
      const ledger = await Ledger.findOne({ _id: body.ledgerId, tenantId: guard.user.tenantId }).session(session ?? null);
      if (!company) throw new Error("Company not found");
      if (!ledger) throw new Error("Party ledger not found");

      // Validate return quantities against original bill if billId provided
      if (body.billId) {
        const origBill = await Bill.findOne({
          _id: body.billId,
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
        })
          .session(session ?? null)
          .lean();
        if (!origBill) throw new Error("Original bill not found");

        const priorReturns = await Return.find({
          billId: body.billId,
          tenantId: guard.user.tenantId,
          status: { $ne: "CANCELLED" },
        })
          .session(session ?? null)
          .lean();

        const returnedQtyByItem = new Map<string, number>();
        for (const r of priorReturns) {
          for (const ri of r.items) {
            const key = ri.itemId ? String(ri.itemId) : ri.itemName;
            returnedQtyByItem.set(key, (returnedQtyByItem.get(key) || 0) + (ri.qty || 0));
          }
        }

        for (const l of items) {
          const key = l.itemId ? String(l.itemId) : l.itemName;
          const origItem = origBill.items.find((bi) => (bi.itemId ? String(bi.itemId) : bi.itemName) === key);
          if (!origItem) {
            throw new Error(`Item "${l.itemName}" was not in original bill ${origBill.billNo}.`);
          }
          const alreadyReturned = returnedQtyByItem.get(key) || 0;
          const eligible = origItem.qty - alreadyReturned;
          if (Number(l.qty) > eligible) {
            throw new Error(
              `Return qty (${l.qty}) for "${l.itemName}" exceeds eligible qty (${eligible}) on ${origBill.billNo}.`
            );
          }
        }
      }

      const returnDate = body.returnDate ? new Date(body.returnDate) : new Date();
      const fy = await MargFinancialYearService.ensureActive(conn, guard.user.tenantId, body.companyId, returnDate, session);
      MargFinancialYearService.assertPeriodOpen(fy);

      const defaultReg = company.gstRegistrations?.find((r) => r.isDefault) || company.gstRegistrations?.[0];
      const calc = MargGSTService.calculateInvoice({
        lines: items,
        supplierGstin: defaultReg?.gstin || company.gstin,
        supplierState: defaultReg?.stateCode || company.state,
        placeOfSupply: ledger.city,
        partyGstin: ledger.gstin,
      });

      const returnNo =
        body.returnNo ||
        (await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          financialYearId: String(fy._id),
          voucherType: returnType,
          session,
        }));

      const [ret] = await Return.create(
        [
          {
            tenantId: guard.user.tenantId,
            companyId: body.companyId,
            financialYearId: fy._id,
            returnNo,
            returnType,
            returnDate,
            status: "POSTED",
            ledgerId: ledger._id,
            ledgerName: body.ledgerName || ledger.name,
            billId: body.billId || null,
            billNo: body.billNo || "",
            items: calc.lines.map((l) => ({
              itemId: l.itemId || null,
              itemName: l.itemName,
              qty: l.qty,
              rate: l.rate,
              gstPct: l.gstPct,
              amount: l.lineTotal,
            })),
            taxableAmount: calc.taxableAmount,
            cgstTotal: calc.cgstTotal,
            sgstTotal: calc.sgstTotal,
            igstTotal: calc.igstTotal,
            totalAmount: calc.grandTotal,
            reason: body.reason || "",
            createdById: guard.user.id,
          },
        ],
        { session }
      );

      // Stock movement
      for (const l of calc.lines) {
        if (l.itemId) {
          await MargInventoryService.recordMovement(
            conn,
            {
              tenantId: guard.user.tenantId,
              companyId: body.companyId,
              itemId: String(l.itemId),
              movementType: returnType === "SALES_RETURN" ? "SALES_RETURN_INWARD" : "PURCHASE_RETURN_OUTWARD",
              direction: returnType === "SALES_RETURN" ? "IN" : "OUT",
              qty: l.qty,
              rate: l.rate,
              sourceDocId: String(ret._id),
              sourceDocType: returnType,
              sourceDocNo: returnNo,
              movementDate: returnDate,
              createdById: guard.user.id,
            },
            session
          );
        }
      }

      // GST record
      await MargGSTService.recordTaxEntry(
        conn,
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          financialYearId: String(fy._id),
          direction: returnType === "SALES_RETURN" ? "OUTPUT" : "INPUT",
          docType: returnType === "SALES_RETURN" ? "CREDIT_NOTE" : "DEBIT_NOTE",
          sourceDocId: String(ret._id),
          docNo: returnNo,
          docDate: returnDate,
          partyId: String(ledger._id),
          partyName: ledger.name,
          partyGstin: ledger.gstin,
          placeOfSupply: ledger.city,
          calc,
        },
        session
      );

      // Double-entry Journal
      const partyAcc = await MargAccountingService.ensureAccountForLedger(conn, ledger, session);
      if (!partyAcc) throw new Error("Party account missing");
      const sysAccounts = await getMargAccountModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId: body.companyId, isSystem: true })
        .session(session ?? null)
        .lean();
      const byCode = new Map(sysAccounts.map((a) => [a.code, a]));

      const jLines: JournalLineInput[] = [];
      if (returnType === "SALES_RETURN") {
        if (calc.taxableAmount > 0) {
          const s = byCode.get("SALES")!;
          jLines.push({ accountId: String(s._id), accountName: s.name, debit: calc.taxableAmount, credit: 0 });
        }
        if (calc.cgstTotal > 0) {
          const a = byCode.get("OUTPUT_CGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: calc.cgstTotal, credit: 0 });
        }
        if (calc.sgstTotal > 0) {
          const a = byCode.get("OUTPUT_SGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: calc.sgstTotal, credit: 0 });
        }
        if (calc.igstTotal > 0) {
          const a = byCode.get("OUTPUT_IGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: calc.igstTotal, credit: 0 });
        }
        jLines.push({
          accountId: String(partyAcc._id),
          accountName: partyAcc.name,
          partyId: String(ledger._id),
          debit: 0,
          credit: calc.grandTotal,
        });
      } else {
        jLines.push({
          accountId: String(partyAcc._id),
          accountName: partyAcc.name,
          partyId: String(ledger._id),
          debit: calc.grandTotal,
          credit: 0,
        });
        if (calc.taxableAmount > 0) {
          const p = byCode.get("PURCHASE")!;
          jLines.push({ accountId: String(p._id), accountName: p.name, debit: 0, credit: calc.taxableAmount });
        }
        if (calc.cgstTotal > 0) {
          const a = byCode.get("INPUT_CGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.cgstTotal });
        }
        if (calc.sgstTotal > 0) {
          const a = byCode.get("INPUT_SGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.sgstTotal });
        }
        if (calc.igstTotal > 0) {
          const a = byCode.get("INPUT_IGST")!;
          jLines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.igstTotal });
        }
      }

      const { journal } = await MargAccountingService.postJournal(
        conn,
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          financialYearId: String(fy._id),
          voucherNo: returnNo,
          voucherType: returnType,
          voucherDate: returnDate,
          sourceDocId: String(ret._id),
          sourceDocType: returnType,
          narration: body.reason || `${returnType} ${returnNo}`,
          createdById: guard.user.id,
          idempotencyKey: `RETURN_POST_${String(ret._id)}`,
          lines: jLines,
        },
        session
      );

      ret.journalId = journal._id;
      await ret.save({ session });
      return ret;
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save return" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const guard = await guardApiRoute(req, {
      resourceType: "Invoice",
      action: body.action === "CANCEL" ? "cancel" : "update",
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const Return = getMargReturnModel(conn);
    const existing = await Return.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!existing) return NextResponse.json({ error: "Return not found" }, { status: 404 });

    if (body.action === "CANCEL") {
      if (existing.status === "CANCELLED") {
        return NextResponse.json({ error: "Return already cancelled" }, { status: 400 });
      }
      await MargPostingEngine.runInTransaction(conn, async (session) => {
        const companyId = String(existing.companyId || "");
        for (const l of existing.items) {
          if (l.itemId && companyId) {
            await MargInventoryService.recordMovement(
              conn,
              {
                tenantId: guard.user.tenantId,
                companyId,
                itemId: String(l.itemId),
                movementType: "STOCK_ADJUSTMENT",
                direction: existing.returnType === "SALES_RETURN" ? "OUT" : "IN",
                qty: l.qty,
                rate: l.rate,
                sourceDocId: String(existing._id),
                sourceDocType: `${existing.returnType}_CANCEL`,
                sourceDocNo: existing.returnNo,
                createdById: guard.user.id,
              },
              session
            );
          }
        }
        if (companyId) {
          await MargGSTService.markReversed(conn, guard.user.tenantId, companyId, String(existing._id), session);
        }
        if (existing.journalId && companyId) {
          const fy = await MargFinancialYearService.ensureActive(conn, guard.user.tenantId, companyId, new Date(), session);
          const revNo = await MargNumberingService.getNextVoucherNumber(conn, {
            tenantId: guard.user.tenantId,
            companyId,
            financialYearId: String(fy._id),
            voucherType: "JOURNAL",
            session,
          });
          await MargAccountingService.reverseJournal(
            conn,
            {
              tenantId: guard.user.tenantId,
              companyId,
              journalId: String(existing.journalId),
              reversedById: guard.user.id,
              reason: body.reason || `Cancelled ${existing.returnNo}`,
              voucherNo: revNo,
            },
            session
          );
        }
        existing.status = "CANCELLED";
        await existing.save({ session });
      });
      return NextResponse.json({ data: existing });
    }

    if (body.reason !== undefined) existing.reason = body.reason;
    if (body.returnDate) existing.returnDate = new Date(body.returnDate);
    await existing.save();
    return NextResponse.json({ data: existing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update return" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const existing = await getMargReturnModel(conn).findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ ok: true });

  if ((existing.status || "POSTED") === "POSTED") {
    return NextResponse.json(
      { error: "Posted returns cannot be deleted. Use CANCEL to reverse stock & accounting." },
      { status: 400 }
    );
  }

  await getMargReturnModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
