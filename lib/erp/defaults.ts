import type { Connection, Types } from "mongoose";
import { getErpAccountModel, getErpStockItemModel, getErpSupplierModel } from "@/models/ErpSuite";

export async function ensureErpDefaults(conn: Connection, tenantId: Types.ObjectId | string) {
  const Account = getErpAccountModel(conn);
  const Stock = getErpStockItemModel(conn);
  const Supplier = getErpSupplierModel(conn);

  if ((await Account.countDocuments({ tenantId })) === 0) {
    await Account.insertMany([
      { tenantId, code: "1100", name: "Cash & Bank", rootType: "ASSET", company: "NovaCorp HQ", costCenter: "Main - HQ", currency: "INR", balance: 450000 },
      { tenantId, code: "1200", name: "Accounts Receivable", rootType: "ASSET", company: "NovaCorp HQ", costCenter: "Sales - HQ", currency: "INR", balance: 185000 },
      { tenantId, code: "2100", name: "Accounts Payable", rootType: "LIABILITY", company: "NovaCorp HQ", costCenter: "Procurement", currency: "INR", balance: 92000 },
      { tenantId, code: "2200", name: "GST / VAT Payable", rootType: "LIABILITY", company: "NovaCorp HQ", costCenter: "Compliance", currency: "INR", balance: 34000 },
      { tenantId, code: "3100", name: "Retained Earnings", rootType: "EQUITY", company: "NovaCorp HQ", costCenter: "Main - HQ", currency: "INR", balance: 500000 },
      { tenantId, code: "4100", name: "Product & Service Revenue", rootType: "INCOME", company: "NovaCorp HQ", costCenter: "Sales - HQ", currency: "INR", balance: 820000 },
      { tenantId, code: "5100", name: "Cost of Goods Sold", rootType: "EXPENSE", company: "NovaCorp HQ", costCenter: "Operations", currency: "INR", balance: 310000 },
    ]);
  }

  if ((await Stock.countDocuments({ tenantId })) === 0) {
    await Stock.insertMany([
      { tenantId, sku: "GPS-TRK-01", name: "Fleet GPS Tracker Pro", barcode: "89010000101", uom: "Nos", warehouse: "Main Warehouse", qty: 120, reorderLevel: 20, valuationRate: 2400, batchNo: "B-2026-01", attributes: "4G / Waterproof" },
      { tenantId, sku: "OBD-SEN-02", name: "OBD-II Telematics Dongle", barcode: "89010000102", uom: "Nos", warehouse: "Main Warehouse", qty: 85, reorderLevel: 15, valuationRate: 1500, batchNo: "B-2026-02", attributes: "Plug & Play" },
      { tenantId, sku: "CAB-HAR-03", name: "Heavy Duty Wiring Harness", barcode: "89010000103", uom: "Set", warehouse: "Assembly Store", qty: 12, reorderLevel: 25, valuationRate: 320, batchNo: "B-2026-03", attributes: "2m Copper" },
    ]);
  }

  if ((await Supplier.countDocuments({ tenantId })) === 0) {
    await Supplier.insertMany([
      { tenantId, name: "Apex Electronics Pvt Ltd", email: "orders@apexelectronics.in", phone: "9820011223", rating: 4.8, isApproved: true, onTimeRate: 97, outstandingPayable: 42000 },
      { tenantId, name: "Global Connectors & Cables", email: "supply@globalcables.com", phone: "9811122334", rating: 4.4, isApproved: true, onTimeRate: 92, outstandingPayable: 18500 },
    ]);
  }
}
