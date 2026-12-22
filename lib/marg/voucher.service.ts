import type { Connection } from "mongoose";
import { getMargCashBankModel, getMargLedgerModel, getMargVoucherModel } from "@/models/MargErp";
import { getMargBankReconciliationModel } from "@/models/MargBillAllocation";
import { MargAccountingService } from "@/lib/marg/accounting.service";
import { MargBillAllocationService, type AllocationInput } from "@/lib/marg/bill-allocation.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";
import { round2 } from "@/lib/marg/decimal";

export interface CreateVoucherInput {
  tenantId: string;
  companyId: string;
  voucherType: "RECEIPT" | "PAYMENT";
  voucherDate?: Date;
  voucherNo?: string;
  ledgerId: string;
  ledgerName?: string;
  billId?: string | null;
  billNo?: string;
  allocations?: AllocationInput[];
  cashBankId: string;
  cashBankName?: string;
  amount: number;
  mode?: "CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS";
  referenceNo?: string;
  narration?: string;
  userId: string;
  idempotencyKey?: string;
}

export class MargVoucherService {
  static async postVoucher(conn: Connection, input: CreateVoucherInput) {
    const amount = round2(Number(input.amount || 0));
    if (amount <= 0) throw new Error("Voucher amount must be greater than zero.");

    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const Voucher = getMargVoucherModel(conn);
      const CashBank = getMargCashBankModel(conn);
      const Ledger = getMargLedgerModel(conn);

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const cashBank = await CashBank.findOne({ _id: input.cashBankId, tenantId: input.tenantId }).session(session ?? null);
      const ledger = await Ledger.findOne({ _id: input.ledgerId, tenantId: input.tenantId }).session(session ?? null);
      if (!cashBank) throw new Error("Cash/Bank account not found.");
      if (!ledger) throw new Error("Party ledger not found.");

      const voucherDate = input.voucherDate || new Date();
      const fy = await MargFinancialYearService.ensureActive(conn, input.tenantId, input.companyId, voucherDate, session);
      MargFinancialYearService.assertPeriodOpen(fy);

      const voucherNo =
        input.voucherNo ||
        (await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: input.tenantId,
          companyId: input.companyId,
          financialYearId: String(fy._id),
          voucherType: input.voucherType,
          session,
        }));

      const allocations: AllocationInput[] =
        input.allocations && input.allocations.length > 0
          ? input.allocations
          : input.billId
            ? [{ billId: input.billId, allocatedAmount: amount, allocationType: "AGAINST_BILL" }]
            : [];

      const [voucher] = await Voucher.create(
        [
          {
            tenantId: input.tenantId,
            companyId: input.companyId,
            financialYearId: fy._id,
            voucherNo,
            voucherType: input.voucherType,
            voucherDate,
            status: "POSTED",
            ledgerId: ledger._id,
            ledgerName: input.ledgerName || ledger.name,
            billId: input.billId || (allocations[0]?.billId ?? null),
            billNo: input.billNo || "",
            cashBankId: cashBank._id,
            cashBankName: input.cashBankName || cashBank.name,
            amount,
            unallocatedAmount: amount,
            mode: input.mode || "CASH",
            referenceNo: input.referenceNo || "",
            narration: input.narration || "",
            idempotencyKey: input.idempotencyKey,
            createdById: input.userId,
            postedAt: new Date(),
          },
        ],
        { session }
      );

      if (allocations.length > 0) {
        const allocRes = await MargBillAllocationService.allocateToBills(
          conn,
          {
            tenantId: input.tenantId,
            companyId: input.companyId,
            voucherId: String(voucher._id),
            ledgerId: String(ledger._id),
            totalVoucherAmount: amount,
            allocations,
          },
          session
        );
        voucher.unallocatedAmount = allocRes.unallocatedAmount;
      }

      // Update Cash/Bank balance
      const cashDelta = input.voucherType === "RECEIPT" ? amount : -amount;
      await CashBank.updateOne(
        { _id: cashBank._id, tenantId: input.tenantId },
        { $inc: { currentBalance: cashDelta } },
        { session }
      );

      // Bank reconciliation entry for BANK accounts
      if (cashBank.kind === "BANK") {
        await getMargBankReconciliationModel(conn).create(
          [
            {
              tenantId: input.tenantId,
              companyId: input.companyId,
              cashBankId: cashBank._id,
              voucherId: voucher._id,
              referenceNo: input.referenceNo || voucherNo,
              bookDate: voucherDate,
              amount: cashDelta,
              status: "PENDING",
              notes: `${input.voucherType} ${voucherNo} - ${ledger.name}`,
            },
          ],
          { session }
        );
      }

      // Double-entry journal
      const partyAcc = await MargAccountingService.ensureAccountForLedger(conn, ledger, session);
      const cbAcc = await MargAccountingService.ensureAccountForCashBank(conn, cashBank, session);
      if (!partyAcc || !cbAcc) throw new Error("Failed to resolve accounting ledgers.");

      const isReceipt = input.voucherType === "RECEIPT";
      const { journal } = await MargAccountingService.postJournal(
        conn,
        {
          tenantId: input.tenantId,
          companyId: input.companyId,
          financialYearId: String(fy._id),
          voucherNo,
          voucherType: input.voucherType,
          voucherDate,
          sourceDocId: String(voucher._id),
          sourceDocType: input.voucherType,
          narration: input.narration || `${input.voucherType} ${voucherNo} (${ledger.name})`,
          createdById: input.userId,
          idempotencyKey: `VOUCHER_POST_${String(voucher._id)}`,
          lines: [
            {
              accountId: String(cbAcc._id),
              accountName: cbAcc.name,
              debit: isReceipt ? amount : 0,
              credit: isReceipt ? 0 : amount,
              narration: `${input.mode || "CASH"} ${input.referenceNo || ""}`.trim(),
            },
            {
              accountId: String(partyAcc._id),
              accountName: partyAcc.name,
              partyId: String(ledger._id),
              debit: isReceipt ? 0 : amount,
              credit: isReceipt ? amount : 0,
              narration: `${input.voucherType} ${voucherNo}`,
            },
          ],
        },
        session
      );

      voucher.journalId = journal._id;
      await voucher.save({ session });
      return voucher;
    });
  }

  static async cancelVoucher(
    conn: Connection,
    params: { tenantId: string; companyId: string; voucherId: string; userId: string; reason?: string }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const Voucher = getMargVoucherModel(conn);
      const CashBank = getMargCashBankModel(conn);

      const voucher = await Voucher.findOne({
        _id: params.voucherId,
        tenantId: params.tenantId,
      }).session(session ?? null);
      if (!voucher) throw new Error("Voucher not found.");
      if (voucher.status === "CANCELLED") throw new Error("Voucher is already cancelled.");

      // Reverse bill allocations
      await MargBillAllocationService.reverseAllocationsForVoucher(conn, String(voucher._id), session);
      if (voucher.billId) {
        await MargBillAllocationService.syncBillPaymentStatus(conn, String(voucher.billId), session);
      }

      // Reverse Cash/Bank balance
      const reverseDelta = voucher.voucherType === "RECEIPT" ? -voucher.amount : voucher.amount;
      await CashBank.updateOne(
        { _id: voucher.cashBankId, tenantId: params.tenantId },
        { $inc: { currentBalance: reverseDelta } },
        { session }
      );

      // Reverse Accounting Journal
      if (voucher.journalId && voucher.companyId) {
        const fy = await MargFinancialYearService.ensureActive(
          conn,
          params.tenantId,
          String(voucher.companyId),
          new Date(),
          session
        );
        const revNo = await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: params.tenantId,
          companyId: String(voucher.companyId),
          financialYearId: String(fy._id),
          voucherType: "JOURNAL",
          session,
        });
        await MargAccountingService.reverseJournal(
          conn,
          {
            tenantId: params.tenantId,
            companyId: String(voucher.companyId),
            journalId: String(voucher.journalId),
            reversedById: params.userId,
            reason: params.reason || `Cancelled ${voucher.voucherNo}`,
            voucherNo: revNo,
          },
          session
        );
      }

      voucher.status = "CANCELLED";
      voucher.cancelledAt = new Date();
      await voucher.save({ session });
      return voucher;
    });
  }
}
