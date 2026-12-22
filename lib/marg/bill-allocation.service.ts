import { Types, type ClientSession, type Connection } from "mongoose";
import { getMargBillModel, getMargVoucherModel } from "@/models/MargErp";
import { getMargBillAllocationModel } from "@/models/MargBillAllocation";
import { fromPaise, round2, toPaise } from "@/lib/marg/decimal";

export interface AllocationInput {
  billId: string;
  allocatedAmount: number;
  allocationType?: "AGAINST_BILL" | "ADVANCE" | "ADJUSTMENT";
}

export class MargBillAllocationService {
  static async syncBillPaymentStatus(
    conn: Connection,
    billId: string,
    session?: ClientSession
  ) {
    const Bill = getMargBillModel(conn);
    const Allocation = getMargBillAllocationModel(conn);
    const Voucher = getMargVoucherModel(conn);

    const bill = await Bill.findById(billId).session(session ?? null);
    if (!bill) return null;

    // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
    const allocs = await Allocation.find({ billId: bill._id, isReversed: false }).session(session ?? null).lean();
    const legacyVouchers = await Voucher.find({ billId: bill._id, status: { $ne: "CANCELLED" } })
      .session(session ?? null)
      .lean();

    let paidPaise = 0;
    const allocatedVoucherIds = new Set(allocs.map((a) => String(a.voucherId)));
    for (const a of allocs) {
      paidPaise += toPaise(a.allocatedAmount || 0);
    }
    // Include legacy direct-bill vouchers that predate MargBillAllocation
    for (const v of legacyVouchers) {
      if (!allocatedVoucherIds.has(String(v._id))) {
        paidPaise += toPaise(v.amount || 0);
      }
    }

    const paid = fromPaise(paidPaise);
    bill.paidAmount = paid;
    bill.balanceDue = round2(Math.max(0, bill.grandTotal - paid));
    bill.paymentStatus = paid <= 0 ? "UNPAID" : paid >= bill.grandTotal ? "PAID" : "PARTIAL";
    await bill.save({ session });
    return bill;
  }

  static async allocateToBills(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      voucherId: string;
      ledgerId: string;
      totalVoucherAmount: number;
      allocations: AllocationInput[];
    },
    session?: ClientSession
  ): Promise<{ unallocatedAmount: number }> {
    const Allocation = getMargBillAllocationModel(conn);
    const Bill = getMargBillModel(conn);

    let allocatedTotalPaise = 0;
    const totalPaise = toPaise(params.totalVoucherAmount);

    for (const item of params.allocations) {
      const amt = round2(Number(item.allocatedAmount || 0));
      if (amt <= 0) continue;

      const amtPaise = toPaise(amt);
      allocatedTotalPaise += amtPaise;
      if (allocatedTotalPaise > totalPaise) {
        throw new Error("Total bill allocations exceed voucher amount.");
      }

      const bill = await Bill.findOne({
        _id: item.billId,
        tenantId: params.tenantId,
        companyId: params.companyId,
      }).session(session ?? null);

      if (!bill) throw new Error(`Allocated bill ${item.billId} not found.`);
      if (bill.status === "CANCELLED") throw new Error(`Cannot allocate to cancelled bill ${bill.billNo}.`);

      await Allocation.create(
        [
          {
            tenantId: new Types.ObjectId(params.tenantId),
            companyId: new Types.ObjectId(params.companyId),
            voucherId: new Types.ObjectId(params.voucherId),
            billId: bill._id,
            billNo: bill.billNo,
            ledgerId: new Types.ObjectId(params.ledgerId),
            allocatedAmount: amt,
            allocationType: item.allocationType || "AGAINST_BILL",
            isReversed: false,
            allocatedAt: new Date(),
          },
        ],
        { session }
      );

      await this.syncBillPaymentStatus(conn, String(bill._id), session);
    }

    return {
      unallocatedAmount: fromPaise(Math.max(0, totalPaise - allocatedTotalPaise)),
    };
  }

  static async reverseAllocationsForVoucher(
    conn: Connection,
    voucherId: string,
    session?: ClientSession
  ) {
    const Allocation = getMargBillAllocationModel(conn);
    const active = await Allocation.find({ voucherId, isReversed: false }).session(session ?? null);
    if (active.length === 0) return;

    const billIds = [...new Set(active.map((a) => String(a.billId)))];
    await Allocation.updateMany({ voucherId, isReversed: false }, { $set: { isReversed: true } }, { session });

    for (const billId of billIds) {
      await this.syncBillPaymentStatus(conn, billId, session);
    }
  }
}
