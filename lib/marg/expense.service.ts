import { Types, type ClientSession, type Connection } from "mongoose";
import { getMargCashBankModel, getMargCompanyModel, getMargLedgerModel } from "@/models/MargErp";
import { getMargAccountGroupModel, getMargAccountModel } from "@/models/MargAccounting";
import { getMargBankReconciliationModel } from "@/models/MargBillAllocation";
import { getMargExpenseCategoryModel, getMargExpenseModel } from "@/models/MargExpense";
import { MargAccountingService, type JournalLineInput } from "@/lib/marg/accounting.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { MargGSTService } from "@/lib/marg/gst.service";
import { MargNumberingService } from "@/lib/marg/numbering.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";
import { round2 } from "@/lib/marg/decimal";

export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  code: string;
  name: string;
  expenseNature: "DIRECT" | "INDIRECT";
}> = [
  { code: "RENT", name: "Rent", expenseNature: "INDIRECT" },
  { code: "ELECTRICITY", name: "Electricity", expenseNature: "INDIRECT" },
  { code: "INTERNET_PHONE", name: "Internet and Telephone", expenseNature: "INDIRECT" },
  { code: "OFFICE_SUPPLIES", name: "Office Supplies", expenseNature: "INDIRECT" },
  { code: "SALARY_WAGES", name: "Salary and Wages", expenseNature: "INDIRECT" },
  { code: "TRAVELLING", name: "Travelling", expenseNature: "INDIRECT" },
  { code: "TRANSPORTATION", name: "Transportation", expenseNature: "DIRECT" },
  { code: "REPAIRS_MAINTENANCE", name: "Repairs and Maintenance", expenseNature: "INDIRECT" },
  { code: "MARKETING_ADVERTISING", name: "Marketing and Advertising", expenseNature: "INDIRECT" },
  { code: "SOFTWARE_SUBSCRIPTIONS", name: "Software and Subscriptions", expenseNature: "INDIRECT" },
  { code: "PROFESSIONAL_FEES", name: "Professional Fees", expenseNature: "INDIRECT" },
  { code: "BANK_CHARGES", name: "Bank Charges", expenseNature: "INDIRECT" },
  { code: "INSURANCE", name: "Insurance", expenseNature: "INDIRECT" },
  { code: "FOOD_REFRESHMENTS", name: "Food and Refreshments", expenseNature: "INDIRECT" },
  { code: "OTHER_EXPENSES", name: "Other Expenses", expenseNature: "INDIRECT" },
];

export interface SaveExpenseInput {
  tenantId: string;
  companyId: string;
  expenseDate?: Date;
  categoryCode: string;
  categoryName?: string;
  expenseNature?: "DIRECT" | "INDIRECT";
  title: string;
  vendorLedgerId?: string | null;
  vendorName?: string;
  department?: string;
  branch?: string;
  cashBankId?: string | null;
  mode?: "CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS";
  referenceNo?: string;
  amount: number;
  discountAmount?: number;
  gstPct?: number;
  isGstEligible?: boolean;
  paidAmount?: number;
  attachments?: { name: string; url: string; mimeType: string }[];
  notes?: string;
  userId: string;
  actionMode: "SAVE_DRAFT" | "SUBMIT" | "POST";
  idempotencyKey?: string;
}

export class MargExpenseService {
  static async seedDefaultCategories(
    conn: Connection,
    tenantId: string,
    companyId: string,
    session?: ClientSession
  ) {
    await MargAccountingService.seedCompanyChartOfAccounts(conn, tenantId, companyId, session);
    const Group = getMargAccountGroupModel(conn);
    const Account = getMargAccountModel(conn);
    const Cat = getMargExpenseCategoryModel(conn);

    // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
    const directGrp = await Group.findOne({ tenantId, companyId, code: "DIRECT_EXPENSES" }).session(session ?? null);
    const indirectGrp = await Group.findOne({ tenantId, companyId, code: "INDIRECT_EXPENSES" }).session(session ?? null);

    for (const c of DEFAULT_EXPENSE_CATEGORIES) {
      const grpId = c.expenseNature === "DIRECT" ? directGrp?._id : indirectGrp?._id;
      let accId: Types.ObjectId | null = null;
      if (grpId) {
        const acc = await Account.findOneAndUpdate(
          { tenantId, companyId, code: `EXP_${c.code}` },
          {
            $setOnInsert: {
              tenantId: new Types.ObjectId(tenantId),
              companyId: new Types.ObjectId(companyId),
              groupId: grpId,
              code: `EXP_${c.code}`,
              name: `${c.name} Expense`,
              nature: "EXPENSE",
              isSystem: false,
              isActive: true,
            },
          },
          { upsert: true, returnDocument: "after", session }
        );
        accId = acc._id;
      }

      await Cat.findOneAndUpdate(
        { tenantId, companyId, code: c.code },
        {
          $setOnInsert: {
            tenantId: new Types.ObjectId(tenantId),
            companyId: new Types.ObjectId(companyId),
            code: c.code,
            name: c.name,
            expenseNature: c.expenseNature,
            accountId: accId,
            isSystem: true,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", session }
      );
    }
  }

  static async saveAndMaybePost(conn: Connection, input: SaveExpenseInput) {
    const gross = round2(Number(input.amount || 0));
    if (gross <= 0) throw new Error("Expense amount must be greater than zero.");
    const discountAmount = round2(Math.max(0, Number(input.discountAmount || 0)));
    const taxableAmount = round2(Math.max(0, gross - discountAmount));
    const gstPct = round2(Math.max(0, Number(input.gstPct || 0)));
    const gstAmount = round2((taxableAmount * gstPct) / 100);
    const cgstAmount = round2(gstAmount / 2);
    const sgstAmount = round2(gstAmount - cgstAmount);
    const totalAmount = round2(taxableAmount + gstAmount);

    const paidAmt =
      input.paidAmount !== undefined
        ? round2(Math.min(totalAmount, Math.max(0, Number(input.paidAmount))))
        : input.cashBankId
          ? totalAmount
          : 0;
    const balanceDue = round2(Math.max(0, totalAmount - paidAmt));
    const paymentStatus = paidAmt <= 0 ? "UNPAID" : paidAmt >= totalAmount ? "PAID" : "PARTIAL";

    if (paidAmt > 0 && !input.cashBankId) {
      throw new Error("Select a Cash/Bank account for paid expenses.");
    }
    if (balanceDue > 0 && !input.vendorLedgerId) {
      throw new Error("Select a Vendor/Supplier Ledger for unpaid or partial expenses.");
    }

    return MargPostingEngine.runInTransaction(conn, async (session) => {
      await this.seedDefaultCategories(conn, input.tenantId, input.companyId, session);

      const company = await getMargCompanyModel(conn)
        .findOne({ _id: input.companyId, tenantId: input.tenantId })
        .session(session ?? null)
        .lean();
      if (!company) throw new Error("Company not found.");

      const cat = await getMargExpenseCategoryModel(conn)
        .findOne({ tenantId: input.tenantId, companyId: input.companyId, code: input.categoryCode.toUpperCase() })
        .session(session ?? null)
        .lean();

      const cashBank = input.cashBankId
        ? await getMargCashBankModel(conn)
            .findOne({ _id: input.cashBankId, tenantId: input.tenantId, companyId: input.companyId })
            .session(session ?? null)
        : null;
      const vendor = input.vendorLedgerId
        ? await getMargLedgerModel(conn)
            .findOne({ _id: input.vendorLedgerId, tenantId: input.tenantId })
            .session(session ?? null)
        : null;

      const expenseDate = input.expenseDate || new Date();
      const fy = await MargFinancialYearService.ensureActive(conn, input.tenantId, input.companyId, expenseDate, session);
      if (input.actionMode === "POST") {
        MargFinancialYearService.assertPeriodOpen(fy);
      }

      const expenseNo =
        input.actionMode === "POST"
          ? await MargNumberingService.getNextVoucherNumber(conn, {
              tenantId: input.tenantId,
              companyId: input.companyId,
              financialYearId: String(fy._id),
              voucherType: "EXPENSE",
              session,
            })
          : `DRF-EXP-${Date.now().toString().slice(-6)}`;

      const status =
        input.actionMode === "SAVE_DRAFT"
          ? "DRAFT"
          : input.actionMode === "SUBMIT"
            ? "PENDING_APPROVAL"
            : "POSTED";

      const [expense] = await getMargExpenseModel(conn).create(
        [
          {
            tenantId: input.tenantId,
            companyId: input.companyId,
            financialYearId: fy._id,
            expenseNo,
            expenseDate,
            categoryCode: cat?.code || input.categoryCode.toUpperCase(),
            categoryName: cat?.name || input.categoryName || input.categoryCode,
            expenseNature: cat?.expenseNature || input.expenseNature || "INDIRECT",
            title: input.title.trim(),
            vendorLedgerId: vendor?._id || null,
            vendorName: input.vendorName || vendor?.name || "",
            department: input.department || "",
            branch: input.branch || "",
            cashBankId: cashBank?._id || null,
            cashBankName: cashBank?.name || "",
            mode: input.mode || (cashBank?.kind === "BANK" ? "BANK" : "CASH"),
            referenceNo: input.referenceNo || "",
            amount: gross,
            discountAmount,
            taxableAmount,
            gstPct,
            cgstAmount,
            sgstAmount,
            igstAmount: 0,
            gstAmount,
            isGstEligible: input.isGstEligible !== false,
            totalAmount,
            paidAmount: paidAmt,
            balanceDue,
            paymentStatus,
            attachments: input.attachments || [],
            notes: input.notes || "",
            status,
            idempotencyKey: input.idempotencyKey,
            createdById: input.userId,
            postedAt: status === "POSTED" ? new Date() : null,
          },
        ],
        { session }
      );

      if (status === "POSTED") {
        await this.executePostingEffects(conn, expense, input.userId, session);
      }

      return expense;
    });
  }

  static async postExisting(
    conn: Connection,
    params: { tenantId: string; companyId: string; expenseId: string; userId: string }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const expense = await getMargExpenseModel(conn)
        .findOne({ _id: params.expenseId, tenantId: params.tenantId, companyId: params.companyId })
        .session(session ?? null);
      if (!expense) throw new Error("Expense not found.");
      if (expense.status === "POSTED") return expense;
      if (expense.status === "CANCELLED" || expense.status === "REJECTED") {
        throw new Error(`Cannot post a ${expense.status} expense.`);
      }

      const fy = await MargFinancialYearService.ensureActive(
        conn,
        params.tenantId,
        params.companyId,
        expense.expenseDate,
        session
      );
      MargFinancialYearService.assertPeriodOpen(fy);

      if (expense.expenseNo.startsWith("DRF-")) {
        expense.expenseNo = await MargNumberingService.getNextVoucherNumber(conn, {
          tenantId: params.tenantId,
          companyId: params.companyId,
          financialYearId: String(fy._id),
          voucherType: "EXPENSE",
          session,
        });
      }

      expense.status = "POSTED";
      expense.financialYearId = fy._id;
      expense.postedAt = new Date();
      await expense.save({ session });

      await this.executePostingEffects(conn, expense, params.userId, session);
      return expense;
    });
  }

  private static async executePostingEffects(
    conn: Connection,
    expense: InstanceType<ReturnType<typeof getMargExpenseModel>>,
    userId: string,
    session?: ClientSession
  ) {
    const tenantId = String(expense.tenantId);
    const companyId = String(expense.companyId);

    const cat = await getMargExpenseCategoryModel(conn)
      .findOne({ tenantId, companyId, code: expense.categoryCode })
      .session(session ?? null)
      .lean();

    let expAccId = cat?.accountId ? String(cat.accountId) : "";
    let expAccName = `${expense.categoryName} Expense`;
    if (!expAccId) {
      const grp = await getMargAccountGroupModel(conn)
        .findOne({ tenantId, companyId, code: expense.expenseNature === "DIRECT" ? "DIRECT_EXPENSES" : "INDIRECT_EXPENSES" })
        .session(session ?? null);
      if (!grp) throw new Error("Expense account group missing");
      const acc = await getMargAccountModel(conn).findOneAndUpdate(
        { tenantId, companyId, code: `EXP_${expense.categoryCode}` },
        {
          $setOnInsert: {
            tenantId: expense.tenantId,
            companyId: expense.companyId,
            groupId: grp._id,
            code: `EXP_${expense.categoryCode}`,
            name: expAccName,
            nature: "EXPENSE",
            isSystem: false,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", session }
      );
      expAccId = String(acc._id);
      expAccName = acc.name;
    }

    const lines: JournalLineInput[] = [];

    // If GST is not eligible for ITC, capitalize GST into expense amount
    const expDebit = expense.isGstEligible ? expense.taxableAmount : expense.totalAmount;
    lines.push({
      accountId: expAccId,
      accountName: expAccName,
      debit: expDebit,
      credit: 0,
      narration: `${expense.expenseNo} - ${expense.title}`,
    });

    if (expense.isGstEligible && expense.gstAmount > 0) {
      const sysAccs = await getMargAccountModel(conn)
        .find({ tenantId, companyId, isSystem: true })
        .session(session ?? null)
        .lean();
      const byCode = new Map(sysAccs.map((a) => [a.code, a]));
      const cgst = byCode.get("INPUT_CGST")!;
      const sgst = byCode.get("INPUT_SGST")!;
      if (expense.cgstAmount > 0) {
        lines.push({ accountId: String(cgst._id), accountName: cgst.name, debit: expense.cgstAmount, credit: 0 });
      }
      if (expense.sgstAmount > 0) {
        lines.push({ accountId: String(sgst._id), accountName: sgst.name, debit: expense.sgstAmount, credit: 0 });
      }

      // Record in GST Input Register
      await MargGSTService.recordTaxEntry(
        conn,
        {
          tenantId,
          companyId,
          financialYearId: expense.financialYearId ? String(expense.financialYearId) : null,
          direction: "INPUT",
          docType: "PURCHASE",
          sourceDocId: String(expense._id),
          docNo: expense.expenseNo,
          docDate: expense.expenseDate,
          partyId: expense.vendorLedgerId ? String(expense.vendorLedgerId) : null,
          partyName: expense.vendorName || expense.title,
          calc: {
            treatment: "INTRASTATE",
            supplyType: "REGULAR",
            isRcm: false,
            lines: [
              {
                itemName: expense.title,
                code: expense.categoryCode,
                hsnCode: "9999",
                qty: 1,
                rate: expense.taxableAmount,
                discountPct: 0,
                discountAmount: expense.discountAmount,
                taxableAmount: expense.taxableAmount,
                gstPct: expense.gstPct,
                cgstPct: round2(expense.gstPct / 2),
                sgstPct: round2(expense.gstPct / 2),
                igstPct: 0,
                cessPct: 0,
                cgstAmount: expense.cgstAmount,
                sgstAmount: expense.sgstAmount,
                igstAmount: 0,
                cessAmount: 0,
                lineTotal: expense.totalAmount,
              },
            ],
            subtotal: expense.amount,
            totalDiscount: expense.discountAmount,
            taxableAmount: expense.taxableAmount,
            cgstTotal: expense.cgstAmount,
            sgstTotal: expense.sgstAmount,
            igstTotal: 0,
            cessTotal: 0,
            freight: 0,
            otherCharges: 0,
            crDrNote: 0,
            roundOff: 0,
            grandTotal: expense.totalAmount,
          },
        },
        session
      );
    }

    // Credit Cash/Bank for paidAmount
    if (expense.paidAmount > 0 && expense.cashBankId) {
      const cb = await getMargCashBankModel(conn)
        .findOneAndUpdate(
          { _id: expense.cashBankId, tenantId },
          { $inc: { currentBalance: -expense.paidAmount } },
          { returnDocument: "after", session }
        );
      if (!cb) throw new Error("Cash/Bank account missing.");
      const cbAcc = await MargAccountingService.ensureAccountForCashBank(conn, cb, session);
      if (!cbAcc) throw new Error("Failed to resolve Cash/Bank account.");

      lines.push({
        accountId: String(cbAcc._id),
        accountName: cbAcc.name,
        debit: 0,
        credit: expense.paidAmount,
        narration: `Paid via ${cb.name}`,
      });

      if (cb.kind === "BANK") {
        await getMargBankReconciliationModel(conn).create(
          [
            {
              tenantId: expense.tenantId,
              companyId: expense.companyId,
              cashBankId: cb._id,
              referenceNo: expense.referenceNo || expense.expenseNo,
              bookDate: expense.expenseDate,
              amount: -expense.paidAmount,
              status: "PENDING",
              notes: `Expense ${expense.expenseNo}: ${expense.title}`,
            },
          ],
          { session }
        );
      }
    }

    // Credit Vendor Payable for balanceDue
    if (expense.balanceDue > 0 && expense.vendorLedgerId) {
      const vendor = await getMargLedgerModel(conn).findById(expense.vendorLedgerId).session(session ?? null);
      if (!vendor) throw new Error("Vendor ledger missing.");
      const vAcc = await MargAccountingService.ensureAccountForLedger(conn, vendor, session);
      if (!vAcc) throw new Error("Failed to resolve Vendor payable account.");

      lines.push({
        accountId: String(vAcc._id),
        accountName: vAcc.name,
        partyId: String(vendor._id),
        debit: 0,
        credit: expense.balanceDue,
        narration: `Payable to ${vendor.name}`,
      });
    }

    const { journal } = await MargAccountingService.postJournal(
      conn,
      {
        tenantId,
        companyId,
        financialYearId: expense.financialYearId ? String(expense.financialYearId) : undefined,
        voucherNo: expense.expenseNo,
        voucherType: "EXPENSE",
        voucherDate: expense.expenseDate,
        sourceDocId: String(expense._id),
        sourceDocType: "EXPENSE",
        narration: `${expense.categoryName}: ${expense.title}`,
        createdById: userId,
        approvedById: expense.approvedById || "",
        idempotencyKey: `EXPENSE_POST_${String(expense._id)}`,
        lines,
      },
      session
    );

    expense.journalId = journal._id;
    await expense.save({ session });
  }

  static async recordPayment(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      expenseId: string;
      cashBankId: string;
      amount: number;
      mode?: "CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS";
      referenceNo?: string;
      userId: string;
    }
  ) {
    const payAmt = round2(Number(params.amount || 0));
    if (payAmt <= 0) throw new Error("Payment amount must be positive.");

    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const expense = await getMargExpenseModel(conn)
        .findOne({ _id: params.expenseId, tenantId: params.tenantId, companyId: params.companyId })
        .session(session ?? null);
      if (!expense) throw new Error("Expense not found.");
      if (expense.status !== "POSTED") throw new Error("Only POSTED expenses can be settled.");
      if (payAmt > expense.balanceDue) throw new Error(`Amount exceeds balance due (₹${expense.balanceDue}).`);
      if (!expense.vendorLedgerId) throw new Error("Vendor ledger required for payable settlement.");

      // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
      const cb = await getMargCashBankModel(conn).findOneAndUpdate(
        { _id: params.cashBankId, tenantId: params.tenantId },
        { $inc: { currentBalance: -payAmt } },
        { returnDocument: "after", session }
      );
      const vendor = await getMargLedgerModel(conn).findById(expense.vendorLedgerId).session(session ?? null);
      if (!cb || !vendor) throw new Error("Cash/Bank or Vendor ledger missing.");

      const cbAcc = await MargAccountingService.ensureAccountForCashBank(conn, cb, session);
      const vAcc = await MargAccountingService.ensureAccountForLedger(conn, vendor, session);
      if (!cbAcc || !vAcc) throw new Error("Account resolution failed.");

      const fy = await MargFinancialYearService.ensureActive(conn, params.tenantId, params.companyId, new Date(), session);
      MargFinancialYearService.assertPeriodOpen(fy);
      const payNo = await MargNumberingService.getNextVoucherNumber(conn, {
        tenantId: params.tenantId,
        companyId: params.companyId,
        financialYearId: String(fy._id),
        voucherType: "PAYMENT",
        session,
      });

      await MargAccountingService.postJournal(
        conn,
        {
          tenantId: params.tenantId,
          companyId: params.companyId,
          financialYearId: String(fy._id),
          voucherNo: payNo,
          voucherType: "PAYMENT",
          voucherDate: new Date(),
          sourceDocId: String(expense._id),
          sourceDocType: "EXPENSE_PAYMENT",
          narration: `Settlement for ${expense.expenseNo}`,
          createdById: params.userId,
          lines: [
            { accountId: String(vAcc._id), accountName: vAcc.name, partyId: String(vendor._id), debit: payAmt, credit: 0 },
            { accountId: String(cbAcc._id), accountName: cbAcc.name, debit: 0, credit: payAmt },
          ],
        },
        session
      );

      expense.paidAmount = round2(expense.paidAmount + payAmt);
      expense.balanceDue = round2(Math.max(0, expense.totalAmount - expense.paidAmount));
      expense.paymentStatus = expense.balanceDue <= 0 ? "PAID" : "PARTIAL";
      await expense.save({ session });
      return expense;
    });
  }

  static async cancelExpense(
    conn: Connection,
    params: { tenantId: string; companyId: string; expenseId: string; userId: string; reason?: string }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const expense = await getMargExpenseModel(conn)
        .findOne({ _id: params.expenseId, tenantId: params.tenantId, companyId: params.companyId })
        .session(session ?? null);
      if (!expense) throw new Error("Expense not found.");
      if (expense.status === "CANCELLED") throw new Error("Expense is already cancelled.");

      if (expense.status === "POSTED") {
        if (expense.paidAmount > 0 && expense.cashBankId) {
          await getMargCashBankModel(conn).updateOne(
            { _id: expense.cashBankId, tenantId: params.tenantId },
            { $inc: { currentBalance: expense.paidAmount } },
            { session }
          );
        }
        await MargGSTService.markReversed(conn, params.tenantId, params.companyId, String(expense._id), session);
        if (expense.journalId) {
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
              journalId: String(expense.journalId),
              reversedById: params.userId,
              reason: params.reason || `Cancelled ${expense.expenseNo}`,
              voucherNo: revNo,
            },
            session
          );
        }
      }

      expense.status = "CANCELLED";
      expense.cancelledAt = new Date();
      await expense.save({ session });
      return expense;
    });
  }
}
