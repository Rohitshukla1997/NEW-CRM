# Accounts & Deals (Marg ERP 9 Style) — Complete Architecture, Role Levels & Tech Stack Documentation

> **Purpose**: Comprehensive reference document for **ChatGPT** covering the **Accounts & Deals** module, its **Company-Scoped Workspace** (`/company-workspace/[companyId]`), all **13 accounting/inventory sub-modules**, **L0–L8 Role Hierarchy & RBAC**, **MongoDB/Mongoose schemas**, **API contracts**, and **Tech Stack** in `NovaCRM`.

---

## 1. Tech Stack Used

| Layer | Technology / Library | Version / Details |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router + Turbopack) | `16.4.6` (`useParams()` / `usePathname()` wrapped in `<Suspense>`) |
| **UI Library** | React + TypeScript | React `19.3.0`, TypeScript `^5` |
| **Styling & Components** | Tailwind CSS + shadcn / `@base-ui/react` | Tailwind `4.3.3`, `lucide-react`, `sonner` (toasts) |
| **Database & ODM** | MongoDB + Mongoose | Mongoose `^9.13.1` via `getCoreConnection()` (`lib/db/mongoose.ts`) |
| **Authentication & Security** | `jose` (JWT) + `bcryptjs` | HTTP-only session cookie (`lib/auth/session.ts`) |
| **Authorization & Audit** | Custom Policy Engine (`guardApiRoute`) | `lib/auth/policy.ts` + `models/AuditEvent.ts` |
| **Data & Utilities** | `@tanstack/react-query`, `@tanstack/react-table`, `zod`, `date-fns`, `jspdf`, `exceljs` | Client state, tables, validation, PDF/Excel support |

---

## 2. Role Hierarchy (L0–L8) & Access Control

### 2.1 Hierarchy Tiers (`types/auth.types.ts` & `models/Role.ts`)

| Level | Tier (`HierarchyTier`) | Example Roles | Scope & Permissions in Accounts & Deals |
| :--- | :--- | :--- | :--- |
| **L0** | `SUPERADMIN` | Platform Root / SuperAdmin | Full unrestricted platform access. Bypasses `allowedModules` sidebar filter; full CRUD across all companies, ledgers, bills, vouchers, and audit logs within tenant. |
| **L1** | `DIRECTOR` | Director / Managing Director | Tenant-wide executive access (`DIRECTOR` scope in `evaluatePolicy`). Sees `Accounts & Deals` when `"deals"` is in `allowedModules`. |
| **L2** | `CEO` | Chief Executive Officer | Organization-wide executive access (`CEO` scope in `evaluatePolicy`). Full visibility across company workspaces when `"deals"` is enabled. |
| **L3** | `CSUITE` | CFO, COO, CTO, etc. | Division/department-scoped access. Typically CFO / Finance C-Suite manages company accounts, bills, and ledgers when `"deals"` is in `allowedModules`. |
| **L4** | `DEPARTMENT_HEAD` | Finance Controller, Sales Director, Ops Director | Department-scoped access (`department` scope). Can manage accounts, bills, receipts, payments, and ledgers if `"deals"` is assigned. |
| **L5** | `MANAGER` | Accounts Manager, Sales Manager, Warehouse Manager | Department/team-scoped access for day-to-day billing, vouchers, inventory items, and party ledgers if `"deals"` is assigned. |
| **L6** | `TEAM_LEAD` | Support Lead, Field Supervisor, etc. | Team-scoped operational access if `"deals"` is granted in `allowedModules`. |
| **L7** | `STAFF` | Accountant, Storekeeper, BDE | Self/assigned operational access (e.g., Accountant creating Sales/Purchase bills, Receipts, Payments) when `"deals"` is granted. |
| **L8** | `EXTERNAL` | Auditor (Read-Only), Dealer, Supplier | External portal / restricted read-only access based on `allowedModules` and role policy. |

### 2.2 Enforcement Architecture
1. **Sidebar Visibility (`components/sidebar-02/app-sidebar.tsx`)**:
   - Route entry: `{ id: "deals", title: "Accounts & Deals", link: "/dashboard/deals/company" }`.
   - **L0 (`SUPERADMIN`)** sees all modules automatically.
   - **L1–L8** see `Accounts & Deals` if `user.allowedModules.includes("deals")` (or if `allowedModules` is empty/unrestricted).
2. **API Route Guard (`lib/auth/policy.ts` -> `guardApiRoute`)**:
   - Every `/api/v1/marg/*` route calls `guardApiRoute(req, { resourceType, action })` (`resourceType`: `"Ledger"`, `"Invoice"`, `"Inventory"`, `"Payment"`; `action`: `"list"`, `"create"`, `"update"`, `"delete"`).
   - Enforces **multi-tenant isolation** (`tenantId: guard.user.tenantId`) on every database query and mutation.
   - **Maker-Checker Guard** in `evaluatePolicy`: a user cannot `approve`, `refund`, or `pay` a record where `createdById === user.id`.
   - **Audit Trail**: Every API authorization decision (`ALLOW` / `DENY`) is logged to `AuditEvent` with `actorId`, `actorEmail`, `action`, `resourceType`, `decision`, `reason`, `correlationId`, and `ip`.

---

## 3. Navigation & Workspace Architecture

### 3.1 Two Entry Modes
1. **Company Master Entry (`/dashboard/deals/company`)**:
   - Lists all created companies (`MargCompany`) with Create / Edit / Delete modals and a **View / Open Workspace** button per company.
   - Shared `/dashboard/deals/*` routes also exist for direct module access.
2. **Dedicated Company Workspace (`/company-workspace/[companyId]`)**:
   - Opening a company launches an isolated workspace shell (`components/marg/company-workspace-shell.tsx`, wrapped in `<Suspense>` inside `app/company-workspace/[companyId]/layout.tsx`).
   - Dark sidebar (`#1e2330`) displays the active company name, `companyCode`, `financialYear`, `gstin`, a **Back to Main CRM** link (`/dashboard/deals/company`), and all **13 company-scoped modules**.
   - Every API call inside the workspace passes `?companyId=<companyId>` (and `companyId` in POST/PATCH payloads) so all data is strictly scoped to that company.

---

## 4. All 13 Modules & Business Logic

| # | Module | Workspace Route | API Endpoint | Core Functionality & Accounting/Stock Effects |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Company Creation & Dashboard** | `/dashboard/deals/company` & `/company-workspace/[companyId]` | `/api/v1/marg/companies`, `/api/v1/marg/companies/[id]/dashboard` | CRUD for companies (`companyCode`, `name`, `gstin`, `financialYear`, `state`, `address`, `phone`, `email`, `currency`, `isDefault`). Company Dashboard aggregates `totalSales`, `totalReceivable`, `totalPurchase`, `totalPayable`, `cashBankBalance`, `stockValue`, `itemCount`, `ledgerCount`, `proformaCount`, plus recent bills & vouchers. |
| **2** | **Sales Bill** | `/company-workspace/[companyId]/sales-bill` | `/api/v1/marg/bills?billType=SALES` | Multi-item GST billing (`SB-1001+`). Computes `subtotal`, `discountAmount`, `taxAmount`, `grandTotal`, `paidAmount`, `balanceDue`, and `paymentStatus` (`UNPAID` / `PARTIAL` / `PAID`). **Auto-decrements** `MargItem.currentStock` (`-qty`). |
| **3** | **Purchase Bill** | `/company-workspace/[companyId]/purchase-bill` | `/api/v1/marg/bills?billType=PURCHASE` | Supplier purchase invoices (`PB-1001+`). Computes line taxes & totals. **Auto-increments** `MargItem.currentStock` (`+qty`). |
| **4** | **Item Master (Inventory)** | `/company-workspace/[companyId]/item-master` | `/api/v1/marg/items` | Inventory catalog CRUD: `code`, `name`, `hsnCode`, `unit` (`PCS`), `batchNo`, `mrp`, `purchaseRate`, `saleRate`, `gstPct` (default `18`), `openingStock`, `currentStock`. |
| **5** | **Receipt (Received)** | `/company-workspace/[companyId]/receipt` | `/api/v1/marg/vouchers?voucherType=RECEIPT` | Money received (`RCT-1001+`) via `CASH`, `BANK`, `UPI`, or `CHEQUE`. Links to party ledger (`MargLedger`) and optionally a specific bill (`billId`). **Increments** `MargCashBank.currentBalance` (`+amount`) and **recalculates** linked bill's `paidAmount`, `balanceDue`, and `paymentStatus`. |
| **6** | **Payment (Debit)** | `/company-workspace/[companyId]/payment` | `/api/v1/marg/vouchers?voucherType=PAYMENT` | Money paid out (`PAY-1001+`). Links to party ledger, Cash/Bank account, and optional bill. **Decrements** `MargCashBank.currentBalance` (`-amount`) and syncs linked bill payment status. |
| **7** | **Cash & Bank** | `/company-workspace/[companyId]/cash-bank` | `/api/v1/marg/cash-bank` | CRUD for `CASH` and `BANK` accounts (`name`, `kind`, `bankName`, `accountNo`, `ifsc`, `openingBalance`, `currentBalance`). |
| **8** | **Ledger Creation** | `/company-workspace/[companyId]/ledger-creation` | `/api/v1/marg/ledgers` | Party master CRUD for `SUNDRY_DEBTOR` (Customer) and `SUNDRY_CREDITOR` (Supplier) with `mobile`, `email`, `gstin`, `address`, `city`, `creditLimit`. |
| **9** | **Ledger Account Listing** | `/company-workspace/[companyId]/ledger-listing` | `/api/v1/marg/ledgers`, `/api/v1/marg/bills`, `/api/v1/marg/vouchers` | Displays each party's bills, total billed, total received/paid, and net Dr/Cr balance across transactions. |
| **10** | **Sales Book** | `/company-workspace/[companyId]/sales-book` | `/api/v1/marg/bills?billType=SALES` | Lists all Sales Bills enriched with `linkedVouchers` (from `MargVoucher`), showing how much credit/payment has been received against each invoice and remaining `balanceDue`. |
| **11** | **Purchase & Sales Return** | `/company-workspace/[companyId]/returns` | `/api/v1/marg/returns` | Credit Notes (`SALES_RETURN`, prefix `CN-1001+`) and Debit Notes (`PURCHASE_RETURN`, prefix `DN-1001+`). **Adjusts stock**: `SALES_RETURN` adds `+qty` back to `MargItem.currentStock`; `PURCHASE_RETURN` deducts `-qty`. |
| **12** | **Contra (Cash ↔ Bank)** | `/company-workspace/[companyId]/contra` | `/api/v1/marg/contra` | Internal fund transfers (`CNT-1001+`) between two `MargCashBank` accounts (`fromAccountId` != `toAccountId`). **Atomically** decrements source balance (`-amount`) and increments destination balance (`+amount`). |
| **13** | **Proforma / Quotation** | `/company-workspace/[companyId]/proforma` | `/api/v1/marg/proforma` | Temporary/draft quotes (`PROFORMA` `PI-1001+` or `QUOTATION` `QT-1001+`) with statuses `DRAFT`, `SENT`, `CONVERTED`. Includes **one-click Convert to Sales Bill or Purchase Bill** (creates `MargBill`, updates stock, marks proforma `CONVERTED` with `convertedToType`, `convertedBillId`, `convertedBillNo`). |

---

## 5. Key Files Map

- **Models**:
  - `models/MargErp.ts` — `MargCompany`, `MargItem`, `MargLedger`, `MargCashBank`, `MargBill`, `MargVoucher`, `MargReturn`, `MargContra`
  - `models/MargProforma.ts` — `MargProforma`
  - `models/Role.ts`, `types/auth.types.ts` — Role hierarchy (`L0`–`L8`) and policy types
- **UI Components**:
  - `components/marg/company-workspace-shell.tsx` — Dedicated company workspace sidebar & header
  - `components/marg/bill-crud-view.tsx` — Reusable Sales/Purchase bill CRUD UI with modal, line-item tax math, and table
  - `components/marg/voucher-crud-view.tsx` — Reusable Receipt/Payment voucher CRUD UI linked to bills & Cash/Bank
  - `components/marg/active-company-bar.tsx` — Active company switcher bar
  - `components/sidebar-02/app-sidebar.tsx` — Main CRM sidebar with `allowedModules` & `SUPERADMIN` filtering
- **App Routes**:
  - `app/company-workspace/[companyId]/layout.tsx` & `page.tsx` + 12 sub-module `page.tsx` files
  - `app/dashboard/deals/*` — Main dashboard entry pages
- **API Routes**:
  - `app/api/v1/marg/companies/route.ts` & `app/api/v1/marg/companies/[id]/dashboard/route.ts`
  - `app/api/v1/marg/bills/route.ts`, `items/route.ts`, `ledgers/route.ts`, `cash-bank/route.ts`, `vouchers/route.ts`, `returns/route.ts`, `contra/route.ts`, `proforma/route.ts`
