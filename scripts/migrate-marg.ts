/**
 * Idempotent Marg ERP Legacy Data Migration Script (Phase 9)
 * Usage:
 *   node scripts/migrate-marg.ts --dry-run
 *   node scripts/migrate-marg.ts
 */
import mongoose from "mongoose";
import {
  getMargBillModel,
  getMargCashBankModel,
  getMargCompanyModel,
  getMargContraModel,
  getMargItemModel,
  getMargLedgerModel,
  getMargReturnModel,
  getMargVoucherModel,
} from "../models/MargErp";
import { getMargStockBatchModel, getMargStockMovementModel } from "../models/MargInventory";
import { MargAccountingService } from "../lib/marg/accounting.service";
import { MargFinancialYearService } from "../lib/marg/financial-year.service";

const isDryRun = process.argv.includes("--dry-run");

async function main() {
  const uri = process.env.MONGODB_URI_CORE;
  if (!uri) {
    throw new Error("MONGODB_URI_CORE is not configured in environment.");
  }

  const conn = await mongoose.createConnection(uri, { maxPoolSize: 5 }).asPromise();
  console.log(`[migrate-marg] Connected (${isDryRun ? "DRY-RUN" : "LIVE"})`);

  try {
    const companies = await getMargCompanyModel(conn).find({}).lean();
    console.log(`[migrate-marg] Found ${companies.length} companies.`);

    for (const company of companies) {
      const tenantId = String(company.tenantId);
      const companyId = String(company._id);

      const [ledgers, cashBanks, items, legacyBills, legacyVouchers, legacyReturns, legacyContras] =
        await Promise.all([
          getMargLedgerModel(conn).find({ tenantId, companyId }).lean(),
          getMargCashBankModel(conn).find({ tenantId, companyId }).lean(),
          getMargItemModel(conn).find({ tenantId, companyId }).lean(),
          getMargBillModel(conn).countDocuments({ tenantId, companyId, status: { $exists: false } }),
          getMargVoucherModel(conn).countDocuments({ tenantId, companyId, status: { $exists: false } }),
          getMargReturnModel(conn).countDocuments({ tenantId, companyId, status: { $exists: false } }),
          getMargContraModel(conn).countDocuments({ tenantId, companyId, status: { $exists: false } }),
        ]);

      console.log(
        `[migrate-marg] Company "${company.name}" (${companyId}): ledgers=${ledgers.length}, cashBanks=${cashBanks.length}, items=${items.length}, legacyDocs=${legacyBills + legacyVouchers + legacyReturns + legacyContras}`
      );

      if (isDryRun) continue;

      await MargFinancialYearService.ensureActive(conn, tenantId, companyId);
      await MargAccountingService.seedCompanyChartOfAccounts(conn, tenantId, companyId);

      for (const l of ledgers) {
        await MargAccountingService.ensureAccountForLedger(conn, l);
      }
      for (const cb of cashBanks) {
        await MargAccountingService.ensureAccountForCashBank(conn, cb);
      }

      const Movement = getMargStockMovementModel(conn);
      const Batch = getMargStockBatchModel(conn);
      for (const item of items) {
        if ((item.currentStock || 0) > 0) {
          const hasMove = await Movement.exists({ tenantId, companyId, itemId: item._id });
          if (!hasMove) {
            const batch = await Batch.findOneAndUpdate(
              {
                tenantId: item.tenantId,
                companyId: company._id,
                itemId: item._id,
                batchNo: item.batchNo || "DEFAULT",
                warehouse: item.warehouse || "MAIN",
              },
              {
                $setOnInsert: {
                  tenantId: item.tenantId,
                  companyId: company._id,
                  itemId: item._id,
                  batchNo: item.batchNo || "DEFAULT",
                  warehouse: item.warehouse || "MAIN",
                  mrp: item.mrp || 0,
                  purchaseRate: item.purchaseRate || 0,
                  saleRate: item.saleRate || 0,
                  availableQty: item.currentStock,
                  isActive: true,
                },
              },
              { upsert: true, returnDocument: "after" }
            );
            await Movement.create({
              tenantId: item.tenantId,
              companyId: company._id,
              itemId: item._id,
              itemCode: item.code,
              itemName: item.name,
              batchId: batch._id,
              batchNo: item.batchNo || "DEFAULT",
              warehouse: item.warehouse || "MAIN",
              movementType: "OPENING_STOCK",
              movementDate: new Date(),
              qtyIn: item.currentStock,
              qtyOut: 0,
              rate: item.purchaseRate || 0,
              value: (item.currentStock || 0) * (item.purchaseRate || 0),
              balanceQty: item.currentStock,
              valuationMethod: company.valuationMethod || "FIFO",
              sourceDocType: "MIGRATION_BACKFILL",
              sourceDocNo: item.code,
              notes: "Phase 9 legacy stock backfill",
              createdById: "MIGRATION",
            });
          }
        }
      }

      await Promise.all([
        getMargBillModel(conn).updateMany(
          { tenantId, companyId, status: { $exists: false } },
          { $set: { status: "POSTED" } }
        ),
        getMargVoucherModel(conn).updateMany(
          { tenantId, companyId, status: { $exists: false } },
          { $set: { status: "POSTED" } }
        ),
        getMargReturnModel(conn).updateMany(
          { tenantId, companyId, status: { $exists: false } },
          { $set: { status: "POSTED" } }
        ),
        getMargContraModel(conn).updateMany(
          { tenantId, companyId, status: { $exists: false } },
          { $set: { status: "POSTED" } }
        ),
      ]);
    }

    console.log("[migrate-marg] Completed successfully.");
  } finally {
    await conn.close();
  }
}

main().catch((err) => {
  console.error("[migrate-marg] Failed:", err);
  process.exit(1);
});
