# NovaCRM — Accounts & Deals (Marg ERP 9-Style) Full Working Reference (Frontend + Backend + Database)

> **Purpose**: Complete, up-to-date technical reference of the **implemented** NovaCRM Accounts & Deals ERP system (Phases 0–9 complete) for comparing the current production foundation against external architecture suggestions.

---

## 1. Tech Stack & Core Infrastructure

| Layer | Implemented Stack |
| :--- | :--- |
| **Framework** | Next.js `16.4.6` (App Router + Turbopack + `<Suspense>` on dynamic workspace shell) |
| **Frontend** | React `19.3.0`, TypeScript `^5`, Tailwind CSS `4.3.3`, shadcn / `@base-ui/react`, `lucide-react`, `sonner`, `jsPDF` + `jspdf-autotable`, `ExcelJS` |
| **Database** | MongoDB + Mongoose `^9.13.1` via `getCoreConnection()` (`lib/db/mongoose.ts`) |
| **Auth & Security** | `jose` JWT HTTP-only session (`lib/auth/session.ts`), `bcryptjs`, `guardApiRoute()` (`lib/auth/policy.ts`), `guardMargRoute()` (`lib/marg/guard.ts`), `AuditEvent` (`models/AuditEvent.ts`) |
| **Precision Math** | Fixed-precision paise arithmetic (`lib/marg/decimal.ts` — `toPaise`, `fromPaise`, `round2`, `sumPaise`) |
| **Testing & Build** | Node built-in test runner (`node --test`, **19/19 passing**), `tsc --noEmit` (**0 errors**), `next build` (**Exit 0**) |

---

## 2. Database Layer (MongoDB / Mongoose Models)

### 2.1 Core Business Models (`models/MargErp.ts` & `models/MargProforma.ts`)
- **`MargCompany`**: `tenantId`, `companyCode`, `name`, `gstin`, `financialYear`, `state`, `address`, `phone`, `email`, `currency`, `isDefault`, `negativeStockPolicy` (`"BLOCK" | "WARN" | "ALLOW"`), `valuationMethod` (`"FIFO" | "WEIGHTED_AVG"`), `gstRegistrations[]` (`{ gstin, state, stateCode, legalName, isDefault }`).
- **`MargItem`**: `tenantId`, `companyId`, `code`, `name`, `hsnCode`, `unit`, `batchNo`, `mrp`, `purchaseRate`, `saleRate`, `gstPct`, `openingStock`, `currentStock`, `barcode`, `warehouse`, `minStock`, `maxStock`, `reservedStock`, `isActive`.
- **`MargLedger`**: `tenantId`, `companyId`, `name`, `group` (`"SUNDRY_DEBTOR" | "SUNDRY_CREDITOR"`), `mobile`, `email`, `gstin`, `address`, `city`, `creditLimit`, `openingBalance`, `openingType` (`"DR" | "CR"`).
- **`MargCashBank`**: `tenantId`, `companyId`, `name`, `kind` (`"CASH" | "BANK"`), `bankName`, `accountNo`, `ifsc`, `openingBalance`, `currentBalance`, `accountType` (`"CASH" | "SAVINGS" | "CURRENT" | "CC_OD"`), `isActive`, `lastReconciledDate`, `reconciledBalance`.
- **`MargBill`**: `tenantId`, `companyId`, `financialYearId`, `series`, `billNo`, `billType` (`"SALES" | "PURCHASE"`), `billDate`, `status` (`"DRAFT" | "APPROVED" | "POSTED" | "CANCELLED"`), `ledgerId`, `ledgerName`, `partyGstin`, `placeOfSupply`, `billingAddress`, `shippingAddress`, `warehouse`, `paymentTerms`, `supplyType` (`"REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED"`), `isRcm`, `supplierInvoiceNo`, `items[]` (with `hsnCode`, `batchNo`, `qty`, `freeQty`, `rate`, `discountPct`, `taxableAmount`, `gstPct`, `cgstPct`, `sgstPct`, `igstPct`, `cessPct`, `cgstAmount`, `sgstAmount`, `igstAmount`, `cessAmount`, `amount`), `subtotal`, `taxableAmount`, `taxAmount`, `cgstTotal`, `sgstTotal`, `igstTotal`, `cessTotal`, `freight`, `otherCharges`, `roundOff`, `discountAmount`, `grandTotal`, `paidAmount`, `balanceDue`, `paymentStatus` (`"UNPAID" | "PARTIAL" | "PAID"`), `journalId`, `idempotencyKey`, `createdById`, `approvedById`, `postedAt`, `cancelledAt`.
- **`MargVoucher`**: `tenantId`, `companyId`, `financialYearId`, `voucherNo`, `voucherType` (`"RECEIPT" | "PAYMENT"`), `voucherDate`, `status` (`"DRAFT" | "POSTED" | "CANCELLED"`), `ledgerId`, `ledgerName`, `billId`, `billNo`, `cashBankId`, `cashBankName`, `amount`, `unallocatedAmount`, `mode` (`"CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS"`), `referenceNo`, `narration`, `journalId`, `idempotencyKey`, `createdById`, `approvedById`, `postedAt`, `cancelledAt`.
- **`MargReturn`**: `tenantId`, `companyId`, `financialYearId`, `returnNo`, `returnType` (`"SALES_RETURN" | "PURCHASE_RETURN"`), `returnDate`, `status` (`"POSTED" | "CANCELLED"`), `ledgerId`, `ledgerName`, `billId`, `billNo`, `items[]`, `taxableAmount`, `cgstTotal`, `sgstTotal`, `igstTotal`, `totalAmount`, `reason`, `journalId`, `createdById`.
- **`MargContra`**: `tenantId`, `companyId`, `financialYearId`, `contraNo`, `contraDate`, `status` (`"POSTED" | "CANCELLED"`), `fromAccountId`, `fromAccountName`, `toAccountId`, `toAccountName`, `amount`, `referenceNo`, `narration`, `journalId`, `createdById`.
- **`MargProforma`**: `tenantId`, `companyId`, `docNo`, `docType` (`"PROFORMA" | "QUOTATION"`), `docDate`, `expiryDate`, `ledgerId`, `ledgerName`, `items[]`, `subtotal`, `discountAmount`, `taxAmount`, `grandTotal`, `notes`, `status` (`"DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CONVERTED"`), `convertedToType`, `convertedBillId`, `convertedBillNo`.

### 2.2 Accounting, Inventory, GST & Settlement Models
- **`models/MargAccounting.ts`**:
  - `MargAccountGroup` (16 default groups: Capital, Current Liabilities, Loans, Fixed Assets, Current Assets, Bank Accounts, Cash in Hand, Sundry Debtors, Sundry Creditors, Sales Accounts, Purchase Accounts, Direct/Indirect Expenses, Direct/Indirect Income, Duties & Taxes GST)
  - `MargAccount` (system accounts + auto-linked `ledgerId` / `cashBankId` accounts)
  - `MargFinancialYear` (`label`, `startDate`, `endDate`, `isActive`, `isLocked`, `isClosed`, `closedAt`, `closedById`)
  - `MargVoucherSequence` (unique `(tenantId, companyId, financialYearId, voucherType)` atomic counter)
  - `MargJournal` & `MargJournalLine` (`debitTotal === creditTotal`, `postingStatus: "POSTED" | "REVERSED"`, `reversalOfJournalId`, `reversedByJournalId`, `idempotencyKey`)
- **`models/MargInventory.ts`**:
  - `MargStockBatch` (unique `(tenantId, companyId, itemId, batchNo, warehouse)`, `expiryDate`, `mrp`, `purchaseRate`, `saleRate`, `availableQty`, `reservedQty`)
  - `MargStockMovement` (`OPENING_STOCK`, `PURCHASE_INWARD`, `SALES_OUTWARD`, `SALES_RETURN_INWARD`, `PURCHASE_RETURN_OUTWARD`, `STOCK_ADJUSTMENT`, `STOCK_TRANSFER`, `DAMAGE`, `EXPIRY`, `PHYSICAL_RECONCILIATION`)
- **`models/MargGstRecord.ts`**:
  - `MargGstRecord` (`direction: "OUTPUT" | "INPUT"`, `docType: "SALES" | "PURCHASE" | "CREDIT_NOTE" | "DEBIT_NOTE"`, `partyGstin`, `placeOfSupply`, `supplyType`, `isRcm`, `isReversed`, `hsnSummary[]`)
- **`models/MargBillAllocation.ts`**:
  - `MargBillAllocation` (`voucherId`, `billId`, `allocatedAmount`, `allocationType: "AGAINST_BILL" | "ADVANCE" | "ADJUSTMENT"`, `isReversed`)
  - `MargBankReconciliation` (`cashBankId`, `voucherId`, `referenceNo`, `bookDate`, `bankDate`, `amount`, `status: "PENDING" | "CLEARED" | "BOUNCED"`)

---

## 3. Backend Services & Business Logic (`lib/marg/`)

| Service | File | Responsibilities |
| :--- | :--- | :--- |
| **`MargPostingEngine`** | `lib/marg/posting-engine.ts` | Executes multi-document transactions via MongoDB `startSession()` + `withTransaction()` (with graceful fallback on standalone MongoDB). Orchestrates FY checks, numbering, and journal posting/reversal. |
| **`MargAccountingService`** | `lib/marg/accounting.service.ts` | Seeds 16 Account Groups & 11 System Accounts per company, links `MargLedger` & `MargCashBank` to `MargAccount`, enforces `debitTotal === creditTotal` in paise, enforces idempotency, and creates symmetric `REVERSED` journals. |
| **`MargFinancialYearService`** | `lib/marg/financial-year.service.ts` | Ensures active FY, creates/activates/locks/closes/reopens FYs, and blocks posting into locked or closed periods (`assertPeriodOpen`). |
| **`MargNumberingService`** | `lib/marg/numbering.service.ts` | Atomic `findOneAndUpdate(..., { $inc: { nextNumber: 1 } })` per company, FY, and voucher type (`SB-`, `PB-`, `RCT-`, `PAY-`, `CNT-`, `JV-`, `CN-`, `DN-`). |
| **`MargInventoryService`** | `lib/marg/inventory.service.ts` + `inventory-math.ts` | Records permanent `MargStockMovement`s, updates `MargStockBatch` & `MargItem.currentStock`, computes **FIFO** or **Weighted Average** cost, enforces `negativeStockPolicy` (`BLOCK` / `WARN` / `ALLOW`), and performs atomic warehouse transfers & adjustments. |
| **`MargGSTService`** | `lib/marg/gst.service.ts` + `gst-math.ts` | Validates 15-char GSTIN, resolves Intrastate (`CGST+SGST`) vs. Interstate (`IGST`) vs. Exempt/Nil-Rated using place-of-supply & supply type, handles tax-inclusive pricing, freight, round-off, persists `MargGstRecord`, and computes GSTR-1 / GSTR-3B / HSN / B2B / B2C / RCM / Exempt registers. |
| **`MargBillService`** | `lib/marg/bill.service.ts` | Sales & Purchase lifecycle (`SAVE_DRAFT` → `APPROVE` → `POST` → `CANCEL`). Enforces duplicate `supplierInvoiceNo` check, Maker-Checker on `APPROVE`, atomic stock + GST + double-entry journal on `POST`, and full reversal on `CANCEL`. |
| **`MargBillAllocationService`** | `lib/marg/bill-allocation.service.ts` | Multi-bill settlement, unallocated advance tracking, `syncBillPaymentStatus`, and allocation reversal on voucher cancellation. |
| **`MargVoucherService`** | `lib/marg/voucher.service.ts` | Atomic Receipt & Payment posting (updates `MargCashBank.currentBalance`, creates `MargBillAllocation`, seeds `MargBankReconciliation` for bank accounts, posts balanced `MargJournal`) + `CANCEL` reversal. |
| **`MargReconciliationService`** | `lib/marg/reconciliation.service.ts` | Marks bank entries `CLEARED` / `BOUNCED` / `PENDING` and updates `MargCashBank.reconciledBalance`. |
| **`MargReportService`** | `lib/marg/report.service.ts` | Generates Day Book, Cash Book, Bank Book, Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, Outstanding Receivable/Payable, Sales/Purchase/Receipt/Payment/Contra/Journal Registers, Stock Summary, and Low Stock strictly from posted records. |

---

## 4. Backend API Endpoints (`app/api/v1/marg/`)

- `GET/POST/PATCH/DELETE /api/v1/marg/companies` — Company CRUD
- `GET /api/v1/marg/companies/[id]/dashboard` — Posted-only KPIs (`totalSales`, `totalReceivable`, `totalPurchase`, `totalPayable`, `cashBalance`, `bankBalance`, `cashBankBalance`, `stockValue`, `gstLiability`, `gstInputCredit`, `netProfit`, recent bills & vouchers)
- `GET/POST/PATCH/DELETE /api/v1/marg/bills` — Sales & Purchase bills (`SAVE_DRAFT`, `POST`, `APPROVE`, `CANCEL`; blocks deleting `POSTED` bills)
- `GET/POST/PATCH/DELETE /api/v1/marg/items` — Item Master CRUD (records `OPENING_STOCK` movement on creation)
- `GET/POST /api/v1/marg/inventory/movements` — Stock Ledger & `ADJUST` / `TRANSFER` operations
- `GET /api/v1/marg/inventory/batches` — Batch & expiry queries (`?expiringDays=`)
- `GET/POST/PATCH/DELETE /api/v1/marg/ledgers` — Party Ledger CRUD + `?ledgerId=` statement + delete guard if referenced
- `GET/POST/PATCH/DELETE /api/v1/marg/cash-bank` — Cash & Bank accounts CRUD
- `GET/POST /api/v1/marg/cash-bank/reconcile` — Bank Reconciliation register & status update
- `GET/POST/PATCH/DELETE /api/v1/marg/vouchers` — Receipt & Payment vouchers + allocations + `CANCEL` reversal
- `GET/POST/PATCH/DELETE /api/v1/marg/returns` — Sales/Purchase Returns with eligible qty validation + stock/GST/journal posting + `CANCEL` reversal
- `GET/POST/PATCH/DELETE /api/v1/marg/contra` — Atomic Cash ↔ Bank transfers + `CANCEL` reversal
- `GET/POST/PATCH/DELETE /api/v1/marg/proforma` — Proforma/Quotation CRUD + atomic idempotent `CONVERT` to Sales/Purchase bill
- `GET/POST /api/v1/marg/financial-years` (`GET/POST/PATCH`) — Financial Year lifecycle (`ACTIVATE`, `LOCK`, `UNLOCK`, `CLOSE`, `REOPEN`)
- `GET/POST /api/v1/marg/chart-of-accounts` — Auto-seed & manage Account Groups & Accounts
- `GET/POST/PATCH /api/v1/marg/journals` — List posted journals, post manual journals, reverse journals
- `GET/POST /api/v1/marg/gst` — Server-side GST calculation (`CALCULATE`), `VALIDATE_GSTIN`, and GSTR-1/3B/HSN/B2B/B2C/RCM/Exempt reports
- `GET /api/v1/marg/reports` — All Financial, Register & Stock reports

---

## 5. Role Hierarchy (L0–L8) & Security Enforcement

- **Tiers (`types/auth.types.ts`)**: `L0 SUPERADMIN`, `L1 DIRECTOR`, `L2 CEO`, `L3 CSUITE`, `L4 DEPARTMENT_HEAD`, `L5 MANAGER`, `L6 TEAM_LEAD`, `L7 STAFF`, `L8 EXTERNAL`.
- **Sidebar (`components/sidebar-02/app-sidebar.tsx`)**: Shows `Accounts & Deals` (`id: "deals"`) for `L0` or users with `"deals"` in `allowedModules`.
- **API & Service Layer (`lib/marg/permissions.ts` & `lib/marg/guard.ts`)**:
  - **25 granular permission keys** (`sales.invoice.*`, `purchase.invoice.*`, `accounts.voucher.*`, `accounts.master.manage`, `accounts.period.{close,reopen}`, `gst.report.view`, `gst.return.*`, `inventory.{adjust,transfer}`, `bank.reconcile`).
  - **Tenant & Company Isolation**: Every query filters by `tenantId`; L3–L8 users bound to a `companyId` are blocked from cross-company access.
  - **L8 Read-Only**: External users can only call `.view` / `gst.report.view` operations.
  - **L0–L3 Period Control**: Only L0–L3 can close or reopen Financial Years.
  - **L0–L5 Approvals & Reversals**: Only L0–L5 can approve, cancel, or reverse posted transactions.
  - **Maker-Checker**: Creator (`createdById === user.id`) cannot approve their own bill or transaction.
  - **Audit Trail**: Every decision logs to `AuditEvent` with `correlationId` and `ip`.

---

## 6. Frontend Workspace & UI Routes

- **Main Entry**: `/dashboard/deals/company` (Company CRUD + **Open Workspace** button) + `/dashboard/deals/*` pages.
- **Dedicated Company Workspace (`/company-workspace/[companyId]`)**:
  - Shell: `components/marg/company-workspace-shell.tsx` (wrapped in `<Suspense>` in `app/company-workspace/[companyId]/layout.tsx`), dark sidebar (`#1e2330`) showing active company, code, FY, GSTIN, and all module links:
    1. Company Dashboard (`/company-workspace/[companyId]`) — live KPIs including Cash/Bank split, Net Profit, GST Due & ITC
    2. Sales Bill (`.../sales-bill`) — `MargBillCrudView` with server-side GST preview, Draft/Approve/Post/Cancel, PDF download
    3. Purchase Bill (`.../purchase-bill`) — `MargBillCrudView` with Supplier Invoice #, RCM, ITC, PDF download
    4. Item Master (`.../item-master`) — Item CRUD + Stock Adjustment modal + Stock Movements audit table
    5. Receipt (`.../receipt`) & 6. Payment (`.../payment`) — `MargVoucherCrudView` with `NEFT`/`RTGS`, Advance tracking, `CANCEL` reversal
    7. Cash & Bank (`.../cash-bank`) — Account CRUD + Bank Reconciliation Register (`Clear` / `Bounce`)
    8. Ledger Creation (`.../ledger-creation`) & 9. Ledger Account Listing (`.../ledger-listing`)
    10. Sales Book (`.../sales-book`)
    11. Purchase & Sales Return (`.../returns`) — `POSTED`/`CANCELLED` status + atomic reversal
    12. Contra (`.../contra`) — `POSTED`/`CANCELLED` status + atomic reversal
    13. Proforma / Quotation (`.../proforma`) — Quote lifecycle + one-click Convert to Sales/Purchase Bill
    14. Financial & GST Reports (`.../reports`) — Formatted tables + ExcelJS (`.xlsx`) & jsPDF (`.pdf`) export

---

## 7. Verification & Migration

- **Unit Tests (`tests/marg-phase1.test.mjs` – `tests/marg-phase8.test.mjs`)**: **19/19 passed** (`0` failed).
- **TypeScript**: `npx.cmd tsc --noEmit` → **Passed** (Exit `0`).
- **Production Build**: `npx.cmd next build` → **Passed** (Exit `0`).
- **Legacy Migration**: `scripts/migrate-marg.ts` (`--dry-run` and live idempotent backfill).
