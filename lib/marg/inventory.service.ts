import { Types, type ClientSession, type Connection } from "mongoose";
import { getMargCompanyModel, getMargItemModel } from "@/models/MargErp";
import {
  getMargStockBatchModel,
  getMargStockMovementModel,
  type MargStockMovementType,
} from "@/models/MargInventory";
import { round2 } from "@/lib/marg/decimal";
import {
  checkNegativeStockPolicy,
  computeFifoCost,
  computeWeightedAverageRate,
} from "@/lib/marg/inventory-math";
import { MargPostingEngine } from "@/lib/marg/posting-engine";

export interface RecordStockMovementInput {
  tenantId: string;
  companyId: string;
  itemId: string;
  movementType: MargStockMovementType;
  direction: "IN" | "OUT";
  qty: number;
  rate?: number;
  batchNo?: string;
  expiryDate?: Date | string | null;
  warehouse?: string;
  mrp?: number;
  saleRate?: number;
  sourceDocId?: string | null;
  sourceDocType?: string;
  sourceDocNo?: string;
  notes?: string;
  movementDate?: Date;
  createdById: string;
}

export class MargInventoryService {
  static async recordMovement(
    conn: Connection,
    input: RecordStockMovementInput,
    session?: ClientSession
  ) {
    const qty = Number(input.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error("Movement quantity must be greater than zero.");
    }

    const Item = getMargItemModel(conn);
    const Company = getMargCompanyModel(conn);
    const Batch = getMargStockBatchModel(conn);
    const Movement = getMargStockMovementModel(conn);

    // Sequential on purpose: operations inside one MongoDB transaction must not run in parallel.
    const item = await Item.findOne({ _id: input.itemId, tenantId: input.tenantId }).session(session ?? null);
    const company = await Company.findOne({ _id: input.companyId, tenantId: input.tenantId }).session(session ?? null).lean();

    if (!item) throw new Error("Inventory item not found");
    // An item marked "Negative: Yes" may go below zero whatever the company policy says.
    const policy = item.allowNegative ? "ALLOW" : company?.negativeStockPolicy || "BLOCK";
    const valuationMethod = company?.valuationMethod || "FIFO";
    const warehouse = (input.warehouse || item.warehouse || "MAIN").trim();
    const batchNo = (input.batchNo || item.batchNo || "DEFAULT").trim();

    let effectiveRate = Number(input.rate ?? (input.direction === "IN" ? item.purchaseRate : item.saleRate) ?? 0);
    let movementValue = round2(qty * effectiveRate);
    let batchId: Types.ObjectId | null = null;

    if (input.direction === "IN") {
      const batchDoc = await Batch.findOneAndUpdate(
        {
          tenantId: new Types.ObjectId(input.tenantId),
          companyId: new Types.ObjectId(input.companyId),
          itemId: item._id,
          batchNo,
          warehouse,
        },
        {
          $setOnInsert: {
            tenantId: new Types.ObjectId(input.tenantId),
            companyId: new Types.ObjectId(input.companyId),
            itemId: item._id,
            batchNo,
            warehouse,
            isActive: true,
          },
          $set: {
            ...(input.expiryDate ? { expiryDate: new Date(input.expiryDate) } : {}),
            mrp: Number(input.mrp ?? item.mrp ?? 0),
            purchaseRate: effectiveRate || item.purchaseRate || 0,
            saleRate: Number(input.saleRate ?? item.saleRate ?? 0),
          },
          $inc: { availableQty: qty },
        },
        { upsert: true, returnDocument: "after", session }
      );
      batchId = batchDoc._id;
    } else {
      checkNegativeStockPolicy(policy, item.currentStock || 0, qty, item.name);

      const batches = await Batch.find({
        tenantId: input.tenantId,
        companyId: input.companyId,
        itemId: item._id,
        warehouse,
        ...(input.batchNo ? { batchNo } : {}),
      })
        .sort({ expiryDate: 1, createdAt: 1 })
        .session(session ?? null);

      if (valuationMethod === "WEIGHTED_AVG") {
        effectiveRate = computeWeightedAverageRate(batches, item.purchaseRate || effectiveRate);
        movementValue = round2(qty * effectiveRate);
      } else {
        const fifo = computeFifoCost(batches, qty, item.purchaseRate || effectiveRate);
        effectiveRate = fifo.avgRate;
        movementValue = fifo.totalCost;
      }

      let remaining = qty;
      for (const b of batches) {
        if (remaining <= 0) break;
        if (b.availableQty <= 0) continue;
        const deduct = Math.min(remaining, b.availableQty);
        b.availableQty = round2(b.availableQty - deduct);
        await b.save({ session });
        if (!batchId) batchId = b._id;
        remaining -= deduct;
      }
    }

    const delta = input.direction === "IN" ? qty : -qty;
    const updatedItem = await Item.findOneAndUpdate(
      { _id: item._id, tenantId: input.tenantId },
      { $inc: { currentStock: delta } },
      { returnDocument: "after", session }
    );
    const balanceQty = updatedItem ? updatedItem.currentStock : (item.currentStock || 0) + delta;

    const [movement] = await Movement.create(
      [
        {
          tenantId: new Types.ObjectId(input.tenantId),
          companyId: new Types.ObjectId(input.companyId),
          itemId: item._id,
          itemCode: item.code,
          itemName: item.name,
          batchId,
          batchNo,
          warehouse,
          movementType: input.movementType,
          movementDate: input.movementDate || new Date(),
          qtyIn: input.direction === "IN" ? qty : 0,
          qtyOut: input.direction === "OUT" ? qty : 0,
          rate: round2(effectiveRate),
          value: movementValue,
          balanceQty,
          valuationMethod,
          sourceDocId: input.sourceDocId ? new Types.ObjectId(input.sourceDocId) : null,
          sourceDocType: input.sourceDocType || "MANUAL",
          sourceDocNo: input.sourceDocNo || "",
          notes: input.notes || "",
          createdById: input.createdById,
        },
      ],
      { session }
    );

    return { movement, balanceQty };
  }

  static async adjustStock(
    conn: Connection,
    input: {
      tenantId: string;
      companyId: string;
      itemId: string;
      movementType: "STOCK_ADJUSTMENT" | "DAMAGE" | "EXPIRY" | "PHYSICAL_RECONCILIATION";
      direction: "IN" | "OUT";
      qty: number;
      rate?: number;
      batchNo?: string;
      warehouse?: string;
      notes?: string;
      createdById: string;
    }
  ) {
    return MargPostingEngine.runInTransaction(conn, async (session) => {
      return this.recordMovement(
        conn,
        {
          ...input,
          sourceDocType: input.movementType,
        },
        session
      );
    });
  }

  static async transferStock(
    conn: Connection,
    input: {
      tenantId: string;
      companyId: string;
      itemId: string;
      qty: number;
      fromWarehouse: string;
      toWarehouse: string;
      batchNo?: string;
      notes?: string;
      createdById: string;
    }
  ) {
    if (input.fromWarehouse.trim().toUpperCase() === input.toWarehouse.trim().toUpperCase()) {
      throw new Error("Source and destination warehouses must be different.");
    }

    return MargPostingEngine.runInTransaction(conn, async (session) => {
      const outRes = await this.recordMovement(
        conn,
        {
          tenantId: input.tenantId,
          companyId: input.companyId,
          itemId: input.itemId,
          movementType: "STOCK_TRANSFER",
          direction: "OUT",
          qty: input.qty,
          batchNo: input.batchNo,
          warehouse: input.fromWarehouse,
          sourceDocType: "STOCK_TRANSFER",
          notes: `Transfer to ${input.toWarehouse}${input.notes ? ` · ${input.notes}` : ""}`,
          createdById: input.createdById,
        },
        session
      );

      const inRes = await this.recordMovement(
        conn,
        {
          tenantId: input.tenantId,
          companyId: input.companyId,
          itemId: input.itemId,
          movementType: "STOCK_TRANSFER",
          direction: "IN",
          qty: input.qty,
          rate: outRes.movement.rate,
          batchNo: input.batchNo,
          warehouse: input.toWarehouse,
          sourceDocType: "STOCK_TRANSFER",
          notes: `Transfer from ${input.fromWarehouse}${input.notes ? ` · ${input.notes}` : ""}`,
          createdById: input.createdById,
        },
        session
      );

      return { outMovement: outRes.movement, inMovement: inRes.movement };
    });
  }

  static async getStockLedger(conn: Connection, tenantId: string, companyId: string, itemId?: string) {
    const query: Record<string, unknown> = { tenantId, companyId };
    if (itemId) query.itemId = itemId;
    return getMargStockMovementModel(conn)
      .find(query)
      .sort({ movementDate: -1, createdAt: -1 })
      .limit(300)
      .lean();
  }

  static async getStockBatches(
    conn: Connection,
    tenantId: string,
    companyId: string,
    opts?: { itemId?: string; expiringDays?: number }
  ) {
    const query: Record<string, unknown> = { tenantId, companyId, isActive: true };
    if (opts?.itemId) query.itemId = opts.itemId;
    if (opts?.expiringDays !== undefined) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() + opts.expiringDays);
      query.expiryDate = { $ne: null, $lte: cutoff };
      query.availableQty = { $gt: 0 };
    }
    return getMargStockBatchModel(conn)
      .find(query)
      .sort({ expiryDate: 1, createdAt: -1 })
      .limit(300)
      .lean();
  }
}
