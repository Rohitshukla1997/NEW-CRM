import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCashBankModel, getMargContraModel } from "@/models/MargErp";
import { MargAccountingService } from "@/lib/marg/accounting.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";
import { round2 } from "@/lib/marg/decimal";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  const data = await getMargContraModel(conn).find(query).sort({ contraDate: -1, createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    if (!body.companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }
    if (body.fromAccountId === body.toAccountId) {
      return NextResponse.json({ error: "Source and destination accounts must be different" }, { status: 400 });
    }

    const amount = round2(Number(body.amount || 0));
    if (amount <= 0) {
      return NextResponse.json({ error: "Contra amount must be greater than zero" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const created = await MargPostingEngine.runInTransaction(conn, async (session) => {
      const Contra = getMargContraModel(conn);
      const CashBank = getMargCashBankModel(conn);

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const fromAcc = await CashBank.findOne({ _id: body.fromAccountId, tenantId: guard.user.tenantId }).session(session ?? null);
      const toAcc = await CashBank.findOne({ _id: body.toAccountId, tenantId: guard.user.tenantId }).session(session ?? null);
      if (!fromAcc || !toAcc) throw new Error("Source or destination account not found.");

      const contraDate = body.contraDate ? new Date(body.contraDate) : new Date();
      const fy = await MargFinancialYearService.ensureActive(conn, guard.user.tenantId, body.companyId, contraDate, session);
      MargFinancialYearService.assertPeriodOpen(fy);

      const contraNo =
        body.contraNo ||
        (await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          financialYearId: String(fy._id),
          voucherType: "CONTRA",
          session,
        }));

      const [doc] = await Contra.create(
        [
          {
            tenantId: guard.user.tenantId,
            companyId: body.companyId,
            financialYearId: fy._id,
            contraNo,
            contraDate,
            status: "POSTED",
            fromAccountId: fromAcc._id,
            fromAccountName: body.fromAccountName || fromAcc.name,
            toAccountId: toAcc._id,
            toAccountName: body.toAccountName || toAcc.name,
            amount,
            referenceNo: body.referenceNo || "",
            narration: body.narration || "",
            createdById: guard.user.id,
          },
        ],
        { session }
      );

      await CashBank.updateOne({ _id: fromAcc._id, tenantId: guard.user.tenantId }, { $inc: { currentBalance: -amount } }, { session });
      await CashBank.updateOne({ _id: toAcc._id, tenantId: guard.user.tenantId }, { $inc: { currentBalance: amount } }, { session });

      const fromLedgerAcc = await MargAccountingService.ensureAccountForCashBank(conn, fromAcc, session);
      const toLedgerAcc = await MargAccountingService.ensureAccountForCashBank(conn, toAcc, session);
      if (!fromLedgerAcc || !toLedgerAcc) throw new Error("Failed to resolve Cash/Bank accounts.");

      const { journal } = await MargAccountingService.postJournal(
        conn,
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          financialYearId: String(fy._id),
          voucherNo: contraNo,
          voucherType: "CONTRA",
          voucherDate: contraDate,
          sourceDocId: String(doc._id),
          sourceDocType: "CONTRA",
          narration: body.narration || `Contra ${fromAcc.name} -> ${toAcc.name}`,
          createdById: guard.user.id,
          idempotencyKey: `CONTRA_POST_${String(doc._id)}`,
          lines: [
            { accountId: String(toLedgerAcc._id), accountName: toLedgerAcc.name, debit: amount, credit: 0 },
            { accountId: String(fromLedgerAcc._id), accountName: fromLedgerAcc.name, debit: 0, credit: amount },
          ],
        },
        session
      );

      doc.journalId = journal._id;
      await doc.save({ session });
      return doc;
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save contra" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const guard = await guardApiRoute(req, {
      resourceType: "Ledger",
      action: body.action === "CANCEL" ? "cancel" : "update",
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const Contra = getMargContraModel(conn);
    const CashBank = getMargCashBankModel(conn);

    const existing = await Contra.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!existing) return NextResponse.json({ error: "Contra entry not found" }, { status: 404 });

    if (body.action === "CANCEL") {
      if (existing.status === "CANCELLED") {
        return NextResponse.json({ error: "Contra already cancelled" }, { status: 400 });
      }
      await MargPostingEngine.runInTransaction(conn, async (session) => {
        // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
        await CashBank.updateOne({ _id: existing.fromAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: existing.amount } }, { session });
        await CashBank.updateOne({ _id: existing.toAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: -existing.amount } }, { session });

        const companyId = String(existing.companyId || "");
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
              reason: body.reason || `Cancelled ${existing.contraNo}`,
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

    if (body.referenceNo !== undefined) existing.referenceNo = body.referenceNo;
    if (body.narration !== undefined) existing.narration = body.narration;
    await existing.save();
    return NextResponse.json({ data: existing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update contra" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const existing = await getMargContraModel(conn).findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ ok: true });

  if ((existing.status || "POSTED") === "POSTED") {
    return NextResponse.json(
      { error: "Posted contra entries cannot be deleted. Use CANCEL to reverse balances & journal." },
      { status: 400 }
    );
  }

  await getMargContraModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
