import type { Connection } from "mongoose";
import { getMargCashBankModel } from "@/models/MargErp";
import { getMargBankReconciliationModel } from "@/models/MargBillAllocation";
import { round2 } from "@/lib/marg/decimal";

export class MargReconciliationService {
  static async listEntries(
    conn: Connection,
    tenantId: string,
    companyId: string,
    cashBankId?: string
  ) {
    const query: Record<string, unknown> = { tenantId, companyId };
    if (cashBankId) query.cashBankId = cashBankId;
    return getMargBankReconciliationModel(conn)
      .find(query)
      .sort({ bookDate: -1, createdAt: -1 })
      .limit(200)
      .lean();
  }

  static async reconcileEntry(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      id: string;
      status: "CLEARED" | "BOUNCED" | "PENDING";
      bankDate?: Date;
      notes?: string;
      userId: string;
    }
  ) {
    const Recon = getMargBankReconciliationModel(conn);
    const entry = await Recon.findOne({
      _id: params.id,
      tenantId: params.tenantId,
      companyId: params.companyId,
    });
    if (!entry) throw new Error("Reconciliation entry not found.");

    entry.status = params.status;
    entry.bankDate = params.status === "PENDING" ? null : params.bankDate || new Date();
    if (params.notes !== undefined) entry.notes = params.notes;
    entry.reconciledById = params.userId;
    await entry.save();

    const cleared = await Recon.find({
      tenantId: params.tenantId,
      companyId: params.companyId,
      cashBankId: entry.cashBankId,
      status: "CLEARED",
    }).lean();

    const bank = await getMargCashBankModel(conn).findById(entry.cashBankId);
    if (bank) {
      const clearedSum = cleared.reduce((s, e) => s + (e.amount || 0), 0);
      bank.reconciledBalance = round2((bank.openingBalance || 0) + clearedSum);
      bank.lastReconciledDate = new Date();
      await bank.save();
    }

    return entry;
  }
}
