import type { ClientSession, Connection } from "mongoose";
import { getMargBillModel, getMargCompanyModel, getMargLedgerModel } from "@/models/MargErp";
import { getMargAccountModel } from "@/models/MargAccounting";
import { MargAccountingService, type JournalLineInput } from "@/lib/marg/accounting.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargGSTService, type GstLineInput } from "@/lib/marg/gst.service";
import type { GstSupplyType } from "@/lib/marg/gst-math";
import { MargInventoryService } from "@/lib/marg/inventory.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";
import { round2 } from "@/lib/marg/decimal";

export interface SaveBillInput {
  tenantId: string;
  companyId: string;
  billType: "SALES" | "PURCHASE";
  billDate?: Date;
  billNo?: string;
  series?: string;
  ledgerId: string;
  ledgerName?: string;
  partyGstin?: string;
  placeOfSupply?: string;
  billingAddress?: string;
  shippingAddress?: string;
  warehouse?: string;
  paymentTerms?: string;
  supplyType?: GstSupplyType;
  isRcm?: boolean;
  supplierInvoiceNo?: string;
  invoiceDiscount?: number;
  freight?: number;
  otherCharges?: number;
  /** Signed: + debit note, − credit note. */
  crDrNote?: number;
  /** Manual round off; omitted = auto round to the rupee. */
  roundOff?: number;
  notes?: string;
  items: Array<GstLineInput & { batchNo?: string; freeQty?: number }>;
  userId: string;
  mode: "DRAFT" | "POST";
  idempotencyKey?: string;
}

export class MargBillService {
  static async assertNoDuplicateSupplierBill(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      ledgerId: string;
      supplierInvoiceNo?: string;
      excludeBillId?: string;
    },
    session?: ClientSession
  ) {
    const inv = (params.supplierInvoiceNo || "").trim();
    if (!inv) return;
    const dup = await getMargBillModel(conn)
      .findOne({
        tenantId: params.tenantId,
        companyId: params.companyId,
        billType: "PURCHASE",
        ledgerId: params.ledgerId,
        supplierInvoiceNo: inv,
        status: { $ne: "CANCELLED" },
        ...(params.excludeBillId ? { _id: { $ne: params.excludeBillId } } : {}),
      })
      .session(session ?? null)
      .lean();
    if (dup) {
      throw new Error(`Duplicate supplier invoice number "${inv}" for this supplier.`);
    }
  }

  static async saveAndMaybePost(conn: Connection, input: SaveBillInput) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const Bill = getMargBillModel(conn);
      const Company = getMargCompanyModel(conn);
      const Ledger = getMargLedgerModel(conn);

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const company = await Company.findOne({ _id: input.companyId, tenantId: input.tenantId }).session(session ?? null).lean();
      const ledger = await Ledger.findOne({ _id: input.ledgerId, tenantId: input.tenantId }).session(session ?? null);
      if (!company) throw new Error("Company not found");
      if (!ledger) throw new Error("Party ledger not found");

      if (input.billType === "PURCHASE") {
        await this.assertNoDuplicateSupplierBill(
          conn,
          {
            tenantId: input.tenantId,
            companyId: input.companyId,
            ledgerId: input.ledgerId,
            supplierInvoiceNo: input.supplierInvoiceNo,
          },
          session
        );
      }

      const billDate = input.billDate || new Date();
      const fy = await MargFinancialYearService.ensureActive(conn, input.tenantId, input.companyId, billDate, session);
      if (input.mode === "POST") {
        MargFinancialYearService.assertPeriodOpen(fy);
      }

      const defaultReg = company.gstRegistrations?.find((r) => r.isDefault) || company.gstRegistrations?.[0];
      const calc = MargGSTService.calculateInvoice({
        lines: input.items,
        supplierGstin: defaultReg?.gstin || company.gstin,
        supplierState: defaultReg?.stateCode || company.state,
        placeOfSupply: input.placeOfSupply || ledger.city,
        partyGstin: input.partyGstin || ledger.gstin,
        supplyType: input.supplyType || "REGULAR",
        isRcm: input.isRcm,
        invoiceDiscount: input.invoiceDiscount,
        freight: input.freight,
        otherCharges: input.otherCharges,
        crDrNote: input.crDrNote,
        roundOff: input.roundOff,
        roundToRupee: true,
      });

      const billNo =
        input.billNo ||
        (input.mode === "DRAFT"
          ? `DRF-${Date.now().toString().slice(-6)}`
          : await MargNumberingService.getNextBillNumber(conn, {
              tenantId: input.tenantId,
              companyId: input.companyId,
              financialYearId: String(fy._id),
              financialYearLabel: fy.label,
              companyAbbreviation: company.abbreviation,
              companyCode: company.companyCode,
              billType: input.billType,
              session,
            }));

      const taxAmount = round2(calc.cgstTotal + calc.sgstTotal + calc.igstTotal + calc.cessTotal);
      const [bill] = await Bill.create(
        [
          {
            tenantId: input.tenantId,
            companyId: input.companyId,
            financialYearId: fy._id,
            series: input.series || "MAIN",
            billNo,
            billType: input.billType,
            billDate,
            status: input.mode === "DRAFT" ? "DRAFT" : "POSTED",
            ledgerId: ledger._id,
            ledgerName: input.ledgerName || ledger.name,
            partyGstin: input.partyGstin || ledger.gstin || "",
            placeOfSupply: input.placeOfSupply || ledger.city || "",
            billingAddress: input.billingAddress || ledger.address || "",
            shippingAddress: input.shippingAddress || "",
            warehouse: input.warehouse || "MAIN",
            paymentTerms: input.paymentTerms || "",
            supplyType: calc.supplyType,
            isRcm: calc.isRcm,
            supplierInvoiceNo: input.supplierInvoiceNo || "",
            items: calc.lines.map((l, idx) => ({
              itemId: l.itemId || null,
              itemName: l.itemName,
              code: l.code,
              hsnCode: l.hsnCode,
              batchNo: input.items[idx]?.batchNo || "",
              qty: l.qty,
              freeQty: Number(input.items[idx]?.freeQty || 0),
              rate: l.rate,
              discountPct: l.discountPct,
              taxableAmount: l.taxableAmount,
              gstPct: l.gstPct,
              cgstPct: l.cgstPct,
              sgstPct: l.sgstPct,
              igstPct: l.igstPct,
              cessPct: l.cessPct,
              cgstAmount: l.cgstAmount,
              sgstAmount: l.sgstAmount,
              igstAmount: l.igstAmount,
              cessAmount: l.cessAmount,
              amount: l.lineTotal,
            })),
            subtotal: calc.subtotal,
            taxableAmount: calc.taxableAmount,
            taxAmount,
            cgstTotal: calc.cgstTotal,
            sgstTotal: calc.sgstTotal,
            igstTotal: calc.igstTotal,
            cessTotal: calc.cessTotal,
            freight: calc.freight,
            otherCharges: calc.otherCharges,
            crDrNote: calc.crDrNote,
            roundOff: calc.roundOff,
            discountAmount: calc.totalDiscount,
            grandTotal: calc.grandTotal,
            paidAmount: 0,
            balanceDue: calc.grandTotal,
            paymentStatus: "UNPAID",
            notes: input.notes || "",
            idempotencyKey: input.idempotencyKey,
            createdById: input.userId,
            postedAt: input.mode === "POST" ? new Date() : null,
          },
        ],
        { session }
      );

      if (input.mode === "POST") {
        await this.executePostingEffects(conn, bill, ledger, calc, input.userId, session);
      }

      return bill;
    });
  }

  private static async executePostingEffects(
    conn: Connection,
    bill: InstanceType<ReturnType<typeof getMargBillModel>>,
    ledger: InstanceType<ReturnType<typeof getMargLedgerModel>>,
    calc: ReturnType<typeof MargGSTService.calculateInvoice>,
    userId: string,
    session?: ClientSession
  ) {
    const companyId = String(bill.companyId);
    const tenantId = String(bill.tenantId);

    // 1. Inventory movements
    for (const l of bill.items) {
      if (l.itemId) {
        const qtyWithFree = Number(l.qty || 0) + Number(l.freeQty || 0);
        await MargInventoryService.recordMovement(
          conn,
          {
            tenantId,
            companyId,
            itemId: String(l.itemId),
            movementType: bill.billType === "SALES" ? "SALES_OUTWARD" : "PURCHASE_INWARD",
            direction: bill.billType === "SALES" ? "OUT" : "IN",
            qty: qtyWithFree,
            rate: l.rate,
            batchNo: l.batchNo || undefined,
            warehouse: bill.warehouse || "MAIN",
            sourceDocId: String(bill._id),
            sourceDocType: bill.billType,
            sourceDocNo: bill.billNo,
            movementDate: bill.billDate,
            createdById: userId,
          },
          session
        );
      }
    }

    // 2. GST Register entry
    await MargGSTService.recordTaxEntry(
      conn,
      {
        tenantId,
        companyId,
        financialYearId: bill.financialYearId ? String(bill.financialYearId) : null,
        direction: bill.billType === "SALES" ? "OUTPUT" : "INPUT",
        docType: bill.billType,
        sourceDocId: String(bill._id),
        docNo: bill.billNo,
        docDate: bill.billDate,
        partyId: String(ledger._id),
        partyName: ledger.name,
        partyGstin: bill.partyGstin,
        placeOfSupply: bill.placeOfSupply,
        supplyType: bill.supplyType,
        isRcm: bill.isRcm,
        calc,
      },
      session
    );

    // 3. Double-Entry Accounting Journal
    const partyAccount = await MargAccountingService.ensureAccountForLedger(conn, ledger, session);
    if (!partyAccount) throw new Error("Failed to resolve party account");

    const sysAccounts = await getMargAccountModel(conn)
      .find({ tenantId, companyId, isSystem: true })
      .session(session ?? null)
      .lean();
    const byCode = new Map(sysAccounts.map((a) => [a.code, a]));

    const lines: JournalLineInput[] = [];
    // CR/DR note adjusts the sales/purchase value; a negative net flips it to the other side.
    const basePlusCharges = round2(
      calc.taxableAmount + calc.freight + calc.otherCharges + (calc.crDrNote || 0)
    );

    if (bill.billType === "SALES") {
      lines.push({
        accountId: String(partyAccount._id),
        accountName: partyAccount.name,
        partyId: String(ledger._id),
        debit: calc.grandTotal,
        credit: 0,
        narration: `Sales Bill ${bill.billNo}`,
      });
      if (basePlusCharges !== 0) {
        const salesAcc = byCode.get("SALES")!;
        lines.push({
          accountId: String(salesAcc._id),
          accountName: salesAcc.name,
          debit: basePlusCharges < 0 ? Math.abs(basePlusCharges) : 0,
          credit: basePlusCharges > 0 ? basePlusCharges : 0,
        });
      }
      if (calc.cgstTotal > 0) {
        const a = byCode.get("OUTPUT_CGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.cgstTotal });
      }
      if (calc.sgstTotal > 0) {
        const a = byCode.get("OUTPUT_SGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.sgstTotal });
      }
      if (calc.igstTotal > 0) {
        const a = byCode.get("OUTPUT_IGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.igstTotal });
      }
      if (calc.cessTotal > 0) {
        const a = byCode.get("OUTPUT_CESS")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: 0, credit: calc.cessTotal });
      }
      if (calc.roundOff !== 0) {
        const a = byCode.get("ROUND_OFF")!;
        lines.push({
          accountId: String(a._id),
          accountName: a.name,
          debit: calc.roundOff < 0 ? Math.abs(calc.roundOff) : 0,
          credit: calc.roundOff > 0 ? calc.roundOff : 0,
        });
      }
    } else {
      if (basePlusCharges !== 0) {
        const purchAcc = byCode.get("PURCHASE")!;
        lines.push({
          accountId: String(purchAcc._id),
          accountName: purchAcc.name,
          debit: basePlusCharges > 0 ? basePlusCharges : 0,
          credit: basePlusCharges < 0 ? Math.abs(basePlusCharges) : 0,
        });
      }
      if (calc.cgstTotal > 0) {
        const a = byCode.get("INPUT_CGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: calc.cgstTotal, credit: 0 });
      }
      if (calc.sgstTotal > 0) {
        const a = byCode.get("INPUT_SGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: calc.sgstTotal, credit: 0 });
      }
      if (calc.igstTotal > 0) {
        const a = byCode.get("INPUT_IGST")!;
        lines.push({ accountId: String(a._id), accountName: a.name, debit: calc.igstTotal, credit: 0 });
      }
      if (calc.roundOff !== 0) {
        const a = byCode.get("ROUND_OFF")!;
        lines.push({
          accountId: String(a._id),
          accountName: a.name,
          debit: calc.roundOff > 0 ? calc.roundOff : 0,
          credit: calc.roundOff < 0 ? Math.abs(calc.roundOff) : 0,
        });
      }
      lines.push({
        accountId: String(partyAccount._id),
        accountName: partyAccount.name,
        partyId: String(ledger._id),
        debit: 0,
        credit: calc.grandTotal,
        narration: `Purchase Bill ${bill.billNo}`,
      });
    }

    const { journal } = await MargAccountingService.postJournal(
      conn,
      {
        tenantId,
        companyId,
        financialYearId: bill.financialYearId ? String(bill.financialYearId) : undefined,
        voucherNo: bill.billNo,
        voucherType: bill.billType,
        voucherDate: bill.billDate,
        sourceDocId: String(bill._id),
        sourceDocType: bill.billType,
        narration: `${bill.billType} Bill ${bill.billNo} - ${ledger.name}`,
        createdById: userId,
        approvedById: bill.approvedById || "",
        idempotencyKey: `BILL_POST_${String(bill._id)}`,
        lines,
      },
      session
    );

    bill.journalId = journal._id;
    await bill.save({ session });
  }

  static async approveBill(
    conn: Connection,
    params: { tenantId: string; companyId: string; billId: string; approverId: string }
  ) {
    const Bill = getMargBillModel(conn);
    const bill = await Bill.findOne({ _id: params.billId, tenantId: params.tenantId, companyId: params.companyId });
    if (!bill) throw new Error("Bill not found");
    if (bill.status !== "DRAFT") throw new Error("Only DRAFT bills can be approved.");
    if (bill.createdById && bill.createdById === params.approverId) {
      throw new Error("Maker-Checker violation: creator cannot approve their own bill.");
    }
    bill.status = "APPROVED";
    bill.approvedById = params.approverId;
    await bill.save();
    return bill;
  }

  static async postExistingBill(
    conn: Connection,
    params: { tenantId: string; companyId: string; billId: string; userId: string }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const Bill = getMargBillModel(conn);
      const Company = getMargCompanyModel(conn);
      const Ledger = getMargLedgerModel(conn);

      const bill = await Bill.findOne({ _id: params.billId, tenantId: params.tenantId, companyId: params.companyId }).session(session ?? null);
      if (!bill) throw new Error("Bill not found");
      if (bill.status === "POSTED") return bill;
      if (bill.status === "CANCELLED") throw new Error("Cancelled bill cannot be posted.");

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const company = await Company.findOne({ _id: params.companyId, tenantId: params.tenantId }).session(session ?? null).lean();
      const ledger = await Ledger.findOne({ _id: bill.ledgerId, tenantId: params.tenantId }).session(session ?? null);
      if (!company || !ledger) throw new Error("Company or party ledger missing");

      const fy = await MargFinancialYearService.ensureActive(conn, params.tenantId, params.companyId, bill.billDate, session);
      MargFinancialYearService.assertPeriodOpen(fy);

      if (bill.billNo.startsWith("DRF-")) {
        bill.billNo = await MargNumberingService.getNextBillNumber(conn, {
          tenantId: params.tenantId,
          companyId: params.companyId,
          financialYearId: String(fy._id),
          financialYearLabel: fy.label,
          companyAbbreviation: company.abbreviation,
          companyCode: company.companyCode,
          billType: bill.billType,
          session,
        });
      }

      const defaultReg = company.gstRegistrations?.find((r) => r.isDefault) || company.gstRegistrations?.[0];
      const calc = MargGSTService.calculateInvoice({
        lines: bill.items.map((l) => ({
          itemId: l.itemId ? String(l.itemId) : null,
          itemName: l.itemName,
          code: l.code,
          hsnCode: l.hsnCode,
          qty: l.qty,
          rate: l.rate,
          discountPct: l.discountPct,
          gstPct: l.gstPct,
          cessPct: l.cessPct,
        })),
        supplierGstin: defaultReg?.gstin || company.gstin,
        supplierState: defaultReg?.stateCode || company.state,
        placeOfSupply: bill.placeOfSupply,
        partyGstin: bill.partyGstin,
        supplyType: bill.supplyType,
        isRcm: bill.isRcm,
        freight: bill.freight,
        otherCharges: bill.otherCharges,
        crDrNote: bill.crDrNote,
        // Re-apply the saved round off so posting a draft keeps the same total.
        roundOff: bill.roundOff,
      });

      bill.status = "POSTED";
      bill.financialYearId = fy._id;
      bill.postedAt = new Date();
      await bill.save({ session });

      await this.executePostingEffects(conn, bill, ledger, calc, params.userId, session);
      return bill;
    });
  }

  static async cancelBill(
    conn: Connection,
    params: { tenantId: string; companyId: string; billId: string; userId: string; reason?: string }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const Bill = getMargBillModel(conn);
      const bill = await Bill.findOne({ _id: params.billId, tenantId: params.tenantId, companyId: params.companyId }).session(session ?? null);
      if (!bill) throw new Error("Bill not found");
      if (bill.status === "CANCELLED") throw new Error("Bill is already cancelled.");

      if (bill.status === "POSTED") {
        // Reverse stock
        for (const l of bill.items) {
          if (l.itemId) {
            const qtyWithFree = Number(l.qty || 0) + Number(l.freeQty || 0);
            await MargInventoryService.recordMovement(
              conn,
              {
                tenantId: params.tenantId,
                companyId: params.companyId,
                itemId: String(l.itemId),
                movementType: "STOCK_ADJUSTMENT",
                direction: bill.billType === "SALES" ? "IN" : "OUT",
                qty: qtyWithFree,
                rate: l.rate,
                batchNo: l.batchNo || undefined,
                warehouse: bill.warehouse || "MAIN",
                sourceDocId: String(bill._id),
                sourceDocType: `${bill.billType}_CANCEL`,
                sourceDocNo: bill.billNo,
                notes: params.reason || `Cancelled ${bill.billNo}`,
                createdById: params.userId,
              },
              session
            );
          }
        }

        // Reverse GST record
        await MargGSTService.markReversed(conn, params.tenantId, params.companyId, String(bill._id), session);

        // Reverse Accounting Journal if present
        if (bill.journalId) {
          const fy = await MargFinancialYearService.ensureActive(conn, params.tenantId, params.companyId, new Date(), session);
          const revNo = await MargNumberingService.getNextVoucherNumber(conn, {
            tenantId: params.tenantId,
            companyId: params.companyId,
            financialYearId: String(fy._id),
            voucherType: "JOURNAL",
            session,
          });
          await MargAccountingService.reverseJournal(
            conn,
            {
              tenantId: params.tenantId,
              companyId: params.companyId,
              journalId: String(bill.journalId),
              reversedById: params.userId,
              reason: params.reason || `Bill ${bill.billNo} cancelled`,
              voucherNo: revNo,
            },
            session
          );
        }
      }

      bill.status = "CANCELLED";
      bill.cancelledAt = new Date();
      await bill.save({ session });
      return bill;
    });
  }
}
