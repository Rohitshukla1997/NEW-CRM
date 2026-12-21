# NovaCRM — Marg ERP Database Upgrade Plan

## 1. Existing Models Preserved & Extended (`models/MargErp.ts`, `models/MargProforma.ts`)
- **`MargCompany`**: Add `gstRegistrations[]`, `negativeStockPolicy` (`"BLOCK"` | `"WARN"` | `"ALLOW"`), `valuationMethod` (`"FIFO"` | `"WEIGHTED_AVG"`), `activeFinancialYearId`.
- **`MargItem`**: Add `barcode`, `minStock`, `maxStock`, `reservedStock`, `warehouse`, `expiryDate` (default), `isActive`.
- **`MargLedger`**: Link to `accountGroupId -> MargAccountGroup`, `accountId -> MargAccount`, `isSystem`, `isDeleted` (soft delete; block delete if referenced).
- **`MargCashBank`**: Link to `accountId -> MargAccount`, `accountType` (`"SAVINGS"` | `"CURRENT"` | `"CC_OD"` | `"CASH"`), `isActive`.
- **`MargBill`**: Add `series`, `financialYearId`, `status` (`"DRAFT"` | `"APPROVED"` | `"POSTED"` | `"CANCELLED"`), `placeOfSupply`, `billingAddress`, `shippingAddress`, `salespersonId`, `warehouse`, `paymentTerms`, `cgstTotal`, `sgstTotal`, `igstTotal`, `cessTotal`, `freight`, `otherCharges`, `roundOff`, `supplierInvoiceNo`, `isRcm`, `journalId`, `idempotencyKey`, `createdById`, `approvedById`, `postedAt`.
- **`MargVoucher`**: Add `financialYearId`, `status` (`"DRAFT"` | `"POSTED"` | `"CANCELLED"`), `journalId`, `unallocatedAmount`, `idempotencyKey`, `createdById`, `approvedById`.
- **`MargReturn`**: Add `financialYearId`, `status`, `cgstTotal`, `sgstTotal`, `igstTotal`, `journalId`, `idempotencyKey`.
- **`MargContra`**: Add `financialYearId`, `status`, `journalId`, `idempotencyKey`.
- **`MargProforma`**: Expand `status` enum to `"DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CONVERTED"`.

## 2. New Domain Models (`models/MargAccounting.ts`, `models/MargInventory.ts`)
- **`MargAccountGroup`**: `tenantId`, `companyId`, `name`, `code`, `nature` (`ASSET` | `LIABILITY` | `INCOME` | `EXPENSE`), `parentGroupId`, `isSystem`.
- **`MargAccount`**: `tenantId`, `companyId`, `groupId`, `name`, `code`, `openingBalance`, `openingType` (`DR` | `CR`), `ledgerId?`, `cashBankId?`, `isSystem`.
- **`MargFinancialYear`**: `tenantId`, `companyId`, `label` (`2026-2027`), `startDate`, `endDate`, `isActive`, `isLocked`, `isClosed`, `closedAt`, `closedById`.
- **`MargVoucherSequence`**: `tenantId`, `companyId`, `financialYearId`, `voucherType`, `prefix`, `nextNumber`, `padding`. Unique index on `(tenantId, companyId, financialYearId, voucherType)`.
- **`MargJournal` & `MargJournalLine`**: Double-entry header & lines with `debitTotal === creditTotal`, `sourceDocId`, `sourceDocType`, `postingStatus` (`POSTED` | `REVERSED`), `reversalOfJournalId`, `idempotencyKey`.
- **`MargBillAllocation`**: `tenantId`, `companyId`, `voucherId`, `billId`, `ledgerId`, `allocatedAmount`, `allocationType` (`AGAINST_BILL` | `ADVANCE` | `ADJUSTMENT`), `allocatedAt`.
- **`MargStockMovement`**: Permanent ledger of all stock changes (`OPENING`, `PURCHASE_IN`, `SALES_OUT`, `SALES_RETURN_IN`, `PURCHASE_RETURN_OUT`, `ADJUSTMENT`, `TRANSFER`, `DAMAGE`, `EXPIRY`, `RECONCILIATION`) with `qtyIn`, `qtyOut`, `rate`, `value`, `balanceQty`, `sourceDocId`, `sourceDocType`.
- **`MargStockBatch`**: Batch/expiry/warehouse tracking per item (`batchNo`, `expiryDate`, `warehouse`, `mrp`, `purchaseRate`, `saleRate`, `availableQty`, `reservedQty`).
