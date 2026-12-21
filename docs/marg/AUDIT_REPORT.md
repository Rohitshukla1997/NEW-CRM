# NovaCRM — Accounts & Deals (Marg ERP) Audit Report

> **Audit Date**: 2026-12-21  
> **Scope**: Existing Marg ERP (`Accounts & Deals`) implementation across `models/`, `app/api/v1/marg/`, `app/dashboard/deals/`, `app/company-workspace/[companyId]/`, `components/marg/`, and `lib/auth/`.

---

## 1. Existing Architecture Summary
- **Framework**: Next.js `16.4.6` App Router, React `19.3.0`, TypeScript `5`, Tailwind CSS `4.3.3`.
- **Database**: MongoDB + Mongoose `^9.13.1` using `getCoreConnection()` (`lib/db/mongoose.ts`).
- **Auth & RBAC**: `jose` JWT HTTP-only session (`lib/auth/session.ts`) + `guardApiRoute()` (`lib/auth/policy.ts`) + `AuditEvent` logging (`models/AuditEvent.ts`).
- **Dual Entry UI**:
  - Main CRM entry: `/dashboard/deals/company` (plus 13 `/dashboard/deals/*` pages using `ActiveCompanyBar` + `localStorage`).
  - Dedicated Company Workspace: `/company-workspace/[companyId]` (`CompanyWorkspaceShell` wrapped in `<Suspense>` in `app/company-workspace/[companyId]/layout.tsx`).
- **Current Transaction Pattern**: Direct CRUD in Next.js API Route Handlers (`app/api/v1/marg/*/route.ts`) mutating `MargBill`, `MargItem.currentStock`, `MargCashBank.currentBalance`, and `MargVoucher` directly without a centralized posting engine, MongoDB transactions, or double-entry journals.

---

## 2. Existing Models & Relationships (`models/MargErp.ts`, `models/MargProforma.ts`)
- `MargCompany`: `tenantId`, `companyCode`, `name`, `gstin`, `financialYear`, `state`, `address`, `phone`, `email`, `currency`, `isDefault`.
- `MargItem`: `tenantId`, `companyId -> MargCompany`, `code`, `name`, `hsnCode`, `unit`, `batchNo`, `mrp`, `purchaseRate`, `saleRate`, `gstPct`, `openingStock`, `currentStock`.
- `MargLedger`: `tenantId`, `companyId -> MargCompany`, `name`, `group` (`SUNDRY_DEBTOR` | `SUNDRY_CREDITOR`), `mobile`, `email`, `gstin`, `address`, `city`, `creditLimit`, `openingBalance`, `openingType` (`DR` | `CR`).
- `MargCashBank`: `tenantId`, `companyId -> MargCompany`, `name`, `kind` (`CASH` | `BANK`), `bankName`, `accountNo`, `ifsc`, `openingBalance`, `currentBalance`.
- `MargBill`: `tenantId`, `companyId -> MargCompany`, `billNo`, `billType` (`SALES` | `PURCHASE`), `billDate`, `ledgerId -> MargLedger`, `ledgerName`, `items[]` (`itemId -> MargItem`, `qty`, `rate`, `discountPct`, `gstPct`, `amount`), `subtotal`, `taxAmount`, `discountAmount`, `grandTotal`, `paidAmount`, `balanceDue`, `paymentStatus` (`UNPAID` | `PARTIAL` | `PAID`), `notes`.
- `MargVoucher`: `tenantId`, `companyId -> MargCompany`, `voucherNo`, `voucherType` (`RECEIPT` | `PAYMENT`), `voucherDate`, `ledgerId -> MargLedger`, `billId -> MargBill`, `cashBankId -> MargCashBank`, `amount`, `mode`, `referenceNo`, `narration`.
- `MargReturn`: `tenantId`, `companyId -> MargCompany`, `returnNo`, `returnType` (`SALES_RETURN` | `PURCHASE_RETURN`), `returnDate`, `ledgerId -> MargLedger`, `billId -> MargBill`, `items[]`, `totalAmount`, `reason`.
- `MargContra`: `tenantId`, `companyId -> MargCompany`, `contraNo`, `contraDate`, `fromAccountId -> MargCashBank`, `toAccountId -> MargCashBank`, `amount`, `referenceNo`, `narration`.
- `MargProforma`: `tenantId`, `companyId -> MargCompany`, `docNo`, `docType` (`PROFORMA` | `QUOTATION`), `docDate`, `ledgerId -> MargLedger`, `items[]`, `subtotal`, `discountAmount`, `taxAmount`, `grandTotal`, `status` (`DRAFT` | `SENT` | `CONVERTED`), `convertedToType`, `convertedBillId -> MargBill`, `convertedBillNo`.

---

## 3. Existing API Route Inventory (`app/api/v1/marg/`)
- `GET/POST/PATCH/DELETE` `/api/v1/marg/companies`
- `GET` `/api/v1/marg/companies/[id]/dashboard`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/bills`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/items`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/ledgers` (supports `?ledgerId=` computed statement)
- `GET/POST/PATCH/DELETE` `/api/v1/marg/cash-bank`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/vouchers` (calls `syncBillPaymentStatus`)
- `GET/POST/PATCH/DELETE` `/api/v1/marg/returns`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/contra`
- `GET/POST/PATCH/DELETE` `/api/v1/marg/proforma` (`PATCH` supports `action: "CONVERT"`)

---

## 4. Existing UI Route & Component Inventory
- **Company Workspace (`app/company-workspace/[companyId]/`)**: `layout.tsx`, `page.tsx` (Dashboard), `sales-bill/page.tsx`, `purchase-bill/page.tsx`, `item-master/page.tsx`, `receipt/page.tsx`, `payment/page.tsx`, `cash-bank/page.tsx`, `ledger-creation/page.tsx`, `ledger-listing/page.tsx`, `sales-book/page.tsx`, `returns/page.tsx`, `contra/page.tsx`, `proforma/page.tsx`.
- **Main Dashboard (`app/dashboard/deals/`)**: `page.tsx` + all 13 matching sub-pages.
- **Shared Components (`components/marg/`)**: `company-workspace-shell.tsx`, `bill-crud-view.tsx`, `voucher-crud-view.tsx`, `active-company-bar.tsx`.

---

## 5. Critical Bugs & Data-Integrity Risks Identified
1. **No Double-Entry Accounting**: Posting bills, vouchers, returns, or contra entries does not generate balanced `MargJournal` / `MargJournalLine` debit/credit records.
2. **Hard Delete on Posted Bills (`DELETE /api/v1/marg/bills`)**: Directly deletes `MargBill` and reverses stock without checking linked `MargVoucher` payments or creating accounting reversal entries.
3. **No MongoDB Multi-Document Transactions**: Sequential writes (e.g., `Bill.create` + `Item.updateOne`, `Voucher.create` + `CashBank.updateOne` + `syncBillPaymentStatus`) are non-atomic; partial failure leaves stock/balances inconsistent.
4. **Race-Prone Voucher/Bill Numbering**: Uses `countDocuments(...) + 1001` instead of an atomic sequence counter (`MargVoucherSequence`), risking duplicate numbers under concurrency.
5. **No Company-Level Access Validation**: `guardApiRoute` checks `tenantId`, but does not validate whether a non-L0 user has permission to access a specific `companyId` passed in query/body.
6. **Hardcoded Flat GST Rate**: `bills/route.ts` and `proforma/route.ts` compute single-line `gstPct` without CGST/SGST vs. IGST split, place-of-supply rules, or GST registers.
7. **Direct Stock Mutation Only**: `MargItem.currentStock` is mutated via `$inc` with no `MargStockMovement` audit trail, batch/expiry tracking, warehouse support, or negative-stock guard.
8. **Missing Granular Action Permissions**: `evaluatePolicy` returns `allowed: true` for most authenticated users on `"Ledger"`, `"Invoice"`, `"Inventory"`, `"Payment"` without checking granular keys (e.g., `sales.invoice.approve`, `accounts.period.close`).
9. **Voucher & Contra Update/Delete Gaps**: `PATCH` on `bills` only updates `notes/billDate/ledgerId` without recalculating items; `MargLedger` deletion is not blocked when referenced by posted bills.
10. **Number Precision**: Totals use `Math.round(...)` on JS `number` instead of Decimal128 / integer paise / fixed decimal arithmetic.
