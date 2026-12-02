# Enterprise Management Platform — All-in-One Master Blueprint & Implementation Guide

> **Consolidated Reference:** Unifies `enterprise_combined_blueprint.md`, `PHASE_WISE_IMPLEMENTATION_GUIDE.md`, `AMAZON_FLIPKART_INTEGRATION_WORKING_DOC.md`, `ANTIGRAVITY_FRONTEND_TEMPLATE_PROMPT.md`, and `AGENTS.md` into a single source of truth.  
> **Project Root:** `d:\CRM NEW`

---

## 1. Engineering & Next.js 16 Rules (`AGENTS.md` + Stack Standards)

1. **Next.js 16+ (App Router, Turbopack, Cache Components):**
   - `cookies()`, `headers()`, `searchParams`, and `usePathname()` in dynamic routes **must** be wrapped in `<Suspense fallback={...}>`.
   - Never import `mongoose` inside `"use client"` components; keep shared enums/DTOs in pure `*.types.ts` files.
   - `shadcn/ui` uses `@base-ui/react` primitives: do not use `asChild` (use `render={<Link ... />}`), guard `onValueChange` for `string | null`, and wrap `<DropdownMenuLabel>` inside `<DropdownMenuGroup>`.
2. **Strict TypeScript (`"strict": true`):**
   - Typed DTOs, Zod schemas, Mongoose interfaces, Server Component props, and `/api/v1/*` Route Handlers.
3. **Database Architecture (2-Database Setup):**
   - **`emp_core` (`MONGODB_URI_CORE`):** MongoDB Atlas Replica Set for ACID multi-document transactions (`Tenant`, `OrgUnit`, `Policy`, `User`, `Lead`, `Task`, `SalesOrder`, `Invoice`, `MarketplaceOrder`, `LedgerAccount`, `Journal`, `Employee`, `Payroll`, `AuditEvent`).
   - **`emp_telemetry` (`MONGODB_URI_TELEMETRY`):** Dedicated MongoDB Time-Series database for high-frequency GPS/IoT `TelemetryEvent` (`LiveData`) pings—never mixed with financial tables.
4. **Data Management & Pagination:**
   - Every table/list handles `page`, `limit`, and `search` **server-side** (`{ data: T[], meta: { page, limit, total, totalPages, hasNextPage, hasPrevPage } }`).
   - Every filter dropdown uses `InfiniteFilterBox` (`Popover` + in-box debounced search + `IntersectionObserver` infinite scroll).

---

## 2. UI/UX Design System & Dashboard Shell

- **Shell:** Collapsible **Dark Navy (`#1e2330`) Sidebar** (`Enterprise Management`, `/shortlogo.svg`, role-filtered routes) + Sticky `h-16` `#1e2330` Header (`SidebarTrigger`, dynamic `DashboardBreadcrumbs`, DiceBear Avatar dropdown with `Log out`).
- **Workspace:** Clean monochrome **Black & White `shadcn/ui`** theme (zero CSS gradients), `Inter` / `Geist` / `Geist_Mono` fonts, `h-dvh overflow-hidden` root so only `<main>` scrolls, `TanstackProvider`, `TooltipProvider`, `WheelScrollLockProvider` (prevents mouse-wheel number input changes), and `Toaster` (`sonner`).
- **Tables:** Both SSR URL-driven `ServerDataTable` and client-hooked `@tanstack/react-table` v8 `DataTable` + `useDataTable({ storageKey, initialPageSize })` (500ms debounced search, `localStorage` persistence).

---

## 3. Dynamic Organization Hierarchy, Departments, Roles & Policy Engine

### 3.1 Dynamic Organization Hierarchy (Configurable DAG — Not Fixed)
- **Illustrative Chain (Customizable per Tenant):** `Board / Shareholders` → `Chairperson / Managing Director` → `CEO` → `C-suite (COO, CTO, CFO, CSO, CMO, CHRO, CIO, CPO, CISO, CLO, CCO, CXO, Chief Procurement Officer)` → `VPs / Directors` → `Heads / GMs` → `Managers` → `Team Leads` → `Individual Contributors / Associates / Field Staff / Interns`. Companies may insert, rename, remove, or reorder levels and create dotted-line/matrix reporting.
- **Supported Entity Types:** `LegalEntity`, `Division`, `Brand`, `Branch`, `CostCenter`, `Department`, `Team`, `Position`, `Employee`, `Contractor`, `Partner`, `Vendor`, `Customer`.
- **Graph & Assignments:** `Tenant` → `LegalEntity` → `OrgUnit` (`HOLDING`, `LEGAL_ENTITY`, `DIVISION`, `BRAND`, `REGION`, `BRANCH`, `COST_CENTER`, `DEPARTMENT`, `TEAM`) → `Position` → `ReportingEdge` (`PRIMARY`, `DOTTED`, `PROJECT` / matrix) → `Assignment` (one identity with multiple effective-dated assignments, temporary acting positions, and cycle prevention).
- **Top-Down Provisioning & Department Cascade:**
  1. **Platform Root (`Super Admin`):** Creates the `Tenant` / `LegalEntity` and provisions the top-level **Director / Managing Director** credentials and root `Assignment`.
  2. **Director / Managing Director → `CEO`:** Provisions the **CEO** (and optional Board/Governance roles) with group/company scope.
  3. **CEO → C-Suite & Department Heads:** Creates **C-Suite** (`COO`, `CTO`, `CFO`, `CSO`, `CMO`, `CHRO`, `CIO`, `CPO`, `CISO`, `CLO`, `CCO`, `CXO`, `Chief Procurement Officer`) and **Department Heads** across the 12 departments.
  4. **Department-Wise Cascade (`Head / VP / Director` → `GM / Manager` → `Team Lead` → `Staff / Field / Intern`):** Each department head/manager can create and assign subordinate roles & credentials **only downward within their own department/reporting tree**, enforced by `evaluatePolicy()` (`create`/`assign` + `reporting tree`/`department` scope) so no user can escalate privileges above their own scope.
- **Cross-Company & Separation of Duties:** Cross-company access requires explicit grants (group executives may view aggregated KPIs without exposing sensitive payroll details); Maker-Checker prevents creators from approving their own high-risk expenses, payroll changes, vendor bank changes, or refunds.

### 3.2 Comprehensive Department & Role Catalogue (12 Departments + Custom Roles)
> **Rule:** Roles are templates only — administrators can create unlimited custom roles and combine role grants with per-user exceptions (`Grant` / `Deny`). Every role defines responsibilities, access scope, dashboards, permitted actions, restricted fields, KPIs, approvals, and escalation paths.

1. **Governance:** Shareholder, Board Member, Chairperson, Managing Director, CEO, Executive Assistant, Internal Auditor.
2. **Executive:** COO, CTO, CFO, CIO, CISO, CSO (Sales), CMO, CHRO, CPO (Product), CCO (Compliance), CLO (Legal), CXO, Chief Procurement Officer, Chief Strategy Officer.
3. **Sales:** Sales Director, Regional/Zonal/Area Manager, Territory Manager, Key Account Manager, Business Development Manager/Executive, Inside Sales, Channel/Dealer Manager, Presales, Sales Operations, Sales Analyst.
4. **Marketing:** Marketing Director, Brand Manager, Growth/Performance Marketer, SEO Specialist, Content/Social Manager, Campaign Manager, Designer, Event Manager, Marketing Analyst.
5. **Engineering:** Engineering Director, Software Architect, Engineering Manager, Tech Lead, Frontend/Backend/Full-stack/Mobile Developer, QA Lead, Manual/Automation QA, DevOps/SRE, Cloud Engineer, DBA, Data Engineer, UI/UX Designer, Scrum Master, Product Manager/Owner, Business Analyst, Release Manager, Technical Writer.
6. **Operations:** Operations Director, Regional Operations Manager, Installation Manager, Field Supervisor, Technician, Dispatch Coordinator, Service Manager, Support Lead, L1/L2/L3 Support, NOC Operator, Fleet/Logistics Coordinator, Quality Inspector.
7. **Finance:** Finance Controller, Accounts Manager, Accountant, AP/AR Executive, Billing Executive, Tax/GST Specialist, Treasury, Collections Executive, Payroll Specialist, Financial Analyst, Internal Auditor.
8. **HR/Admin:** HR Director, HRBP, Recruiter, HR Operations, Attendance/Leave Admin, L&D, Performance Manager, Office Administrator, Facilities, Travel Desk.
9. **Supply Chain:** Procurement Head, Buyer, Vendor Manager, Warehouse Manager, Storekeeper, Inventory Controller, Returns/RMA Specialist, Asset Manager.
10. **Legal/Security:** Legal Counsel, Contract Manager, Compliance Officer, Privacy Officer, Security Administrator, SOC Analyst, Risk Manager.
11. **Customer/Commerce:** Customer Success Manager, Account Manager, Onboarding Specialist, Helpdesk Agent, Ecommerce Manager, Marketplace Operator, Order Processing Executive, Refund/Returns Executive.
12. **External:** Customer Admin/User, Dealer/Distributor, Franchisee, Supplier Portal User, Auditor (read-only), Implementation Partner, Temporary Contractor.

### 3.3 Authorization, Approval & Policy Engine (`evaluatePolicy` + `guardApiRoute`)
- **Mandatory Data Model:** `Tenant`, `LegalEntity`, `OrgUnit`, `Position`, `ReportingEdge`, `User`, `Employee`, `Assignment`, `Role`, `Permission`, `ResourceType`, `Policy`, `PolicyCondition`, `Grant`, `Deny`, `Delegation`, `ApprovalDefinition`, `ApprovalInstance`, `AuditEvent`.
- **18 Actions per Resource:** `create`, `read`, `update`, `delete`, `list`, `export`, `import`, `assign`, `approve`, `reject`, `cancel`, `reopen`, `close`, `refund`, `pay`, `publish`, `configure`, `impersonate` (restricted).
- **11 Scopes:** `self`, `direct reports`, `reporting tree`, `assigned team`, `department`, `branch`, `region`, `brand`, `company`, `group`, `explicit records`.
- **Evaluation Order & Enforcement:**
  1. **Maker-Checker Guard:** Creator cannot approve/refund/pay their own record.
  2. **Delegations:** Effective-dated temporary acting authority with automatic expiry and audit.
  3. **Per-User `Grant` / `Deny`:** Explicit `DENY` always overrides `ALLOW`; default is `DENY`.
  4. **Role `Policy` + ABAC Conditions:** Evaluates role, resource, action, record owner, org scope, project membership, region, amount, employment status, device posture, time, and sensitivity (`eq`/`neq`/`lte`/`gte`/`in`).
  5. **Field & Row Enforcement:** Server-side `fieldMasker` (`***MASKED***` for salary, bank details, tax IDs, customer PII, margins, credentials) and row-level filtering on every API, export, background job, search index, and attachment.
  6. **Approval Engine & Simulator (`/org/simulator`):** Configurable sequential/parallel steps, thresholds, SLAs, escalations, and fallback approvers; simulator explains `ALLOW`/`DENY` with policy version and immutable `AuditEvent` (`correlationId`).

### 3.4 Sample Authorization Matrix (Illustrative — Policy Engine Governs)

| Role | Typical Allowed Scope | High-Risk Restrictions |
| :--- | :--- | :--- |
| **CEO** | Aggregated group KPIs; approved strategic actions | Payroll details only by explicit policy |
| **CTO** | Engineering portfolio, releases, infrastructure | No finance payouts by default |
| **CFO** | Finance, budgets, close, authorized payroll | Cannot self-approve own payment |
| **COO** | Orders, installations, field operations | No unrestricted employee salary |
| **Sales Manager** | Assigned territory leads and quotations | Discount caps and no ledger posting |
| **HR Manager** | Assigned employee HR records | Sensitive payroll fields policy-gated |
| **Developer** | Assigned projects, tasks, code links | No production access by default |
| **Technician** | Assigned work orders and stock | No other territory customer data |
| **Auditor** | Time-bound read-only evidence | No modification or approvals |

---

## 4. Standalone Authentication, Credentials & Hierarchy Session

- **Native Credential Auth:** Authenticates directly against unified `User` in `emp_core` using `bcrypt` password hashing, `tokenVersion` session invalidation, and tenant-scoped account status checks—with zero external RocketSales database or credential dependencies.
- **Cascading Credential Provisioning:** `Super Admin` provisions `Director / MD`, `Director / MD` provisions `CEO`, `CEO` provisions `C-Suite / Department Heads`, and each department head/manager creates & provisions subordinate roles downward within their authorized department & reporting tree (`createdBy` + `AuditEvent` tracked).
- **Hierarchy-Aware Session:** On login, resolves the user's active `Assignment`s, `Position`s, `OrgUnit` scope (`HOLDING` → `TEAM`), `ReportingEdge`s, and `Tenant`/`LegalEntity` bindings directly from `emp_core`.
- **Session Cookie:** Mints an HTTP-only `emp_session` cookie containing the authenticated user ID, `tokenVersion`, `tenantId`, and resolved org-hierarchy context for `guardApiRoute()` and `evaluatePolicy()`.

---

## 5. Director & CEO Executive Revenue Dashboard & PDF Export

- **Metrics (`/dashboard`):** Explicitly separates **Booked Sales Today**, **Invoiced/Recognized Revenue Today**, **Cash Collected Today**, **Approved Expenses Today**, **Net Cash Position**, **Leads Captured**, and **Tasks Completed**, plus paginated **Branch/OrgUnit Performance Matrix**.
- **One-Click PDF Export (`POST /api/v1/dashboards/executive/export`):** Logs `action: "export"` in `AuditEvent` and generates a board-ready monochrome PDF (`jspdf` + `jspdf-autotable`) with `correlationId` audit watermark.

---

## 6. Amazon SP-API & Flipkart Seller Integration & Revenue Pipeline

- **Credential Security:** `MarketplaceIntegration` (`platform: "Amazon" | "Flipkart"`) scoped per `tenantId`/`branchId` with **AES-256-CBC** encrypted `clientSecret` & `refreshToken`, masked `clientId` (`first4••••••••last4`), and Redis OAuth/LWA token caching.
- **Unified Ledger (`MarketplaceOrder`):** Normalizes Flipkart (`/sellers/v3/orders/search`) and Amazon SP-API (`/orders/v0/orders`, `marketplaceId: A21TJRUUN4KGV`) into one collection (`source: "Flipkart" | "Amazon"`) with unique `{ orderItemId, tenantId, branchId }` index and 8-state `fulfillmentStatus` (`TO_ACCEPT` → `TO_PACK` → `TO_DISPATCH` → `IN_TRANSIT` → `PENDING_SERVICE` → `COMPLETED` | `UPCOMING` | `CANCELLED_RETURN`) + `statusHistory[]`.
- **Revenue Analytics:** Excludes `CANCELLED_RETURN`; computes Gross Sales, `todayRevenue` + `todayOrders`, Units Sold, AOV, merged `dailyTrends` by date, and Top Products across both platforms—feeding directly into `/dashboard`.

---

## 7. Phase-Wise Implementation & Status Tracker

| Phase | Module ID & Name | Key Routes & Collections | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0** | `MOD-0.1`–`0.4` Infra, Dual MongoDB, B&W `shadcn/ui`, `ServerDataTable`, `InfiniteFilterBox` | `/api/v1/health`, `coreClient`, `telemetryClient` | **DONE** |
| **Phase 1** | `MOD-1.1` Standalone Identity, Credentials & Hierarchy Auth | `/login`, `/api/v1/auth/*`, `User` | **DONE** |
| **Phase 1** | `MOD-1.2` Dynamic Org Hierarchy & Cycle Guard | `/org/structure`, `/api/v1/org/*`, `Tenant`, `LegalEntity`, `OrgUnit`, `Position`, `ReportingEdge`, `Assignment` | **DONE** |
| **Phase 1** | `MOD-1.3` RBAC/ABAC/ReBAC Policy Engine & Simulator | `/org/policies`, `/org/simulator`, `/api/v1/admin/policies/*`, `Policy`, `GrantOrDeny`, `Delegation`, `AuditEvent` | **DONE** |
| **Phase 1** | `MOD-1.4` Immutable Audit Log & Master Data | `/org/audit`, `/org/settings`, `/api/v1/audit/*`, `/api/v1/master/*`, `Holiday`, `CompanyCalendar`, `NumberSequence` | **DONE** |
| **Phase 1** | `MOD-1.5` Omnichannel CRM, Meta Webhooks & Deduplication | `/crm/leads`, `/api/v1/crm/*`, `/api/v1/webhooks/meta`, `Lead`, `MetaPage` | **DONE** |
| **Phase 1** | `MOD-1.6` Field Tasks & QR Checkpoints | `/operations/tasks`, `/operations/qr`, `/api/v1/tasks/*`, `/api/v1/qr`, `Task`, `QrCheckpoint`, `ScanLog` | **DONE** |
| **Phase 1** | `MOD-1.7` Director/CEO Revenue Dashboard & PDF Export | `/dashboard`, `/api/v1/dashboards/executive/*` | **DONE** |
| **Phase 2** | `MOD-2.1` Dynamic Product Catalog & CPQ | `Product`, `SKU`, `PriceBook`, `Quote`, `InventoryTypeConfig`, `StandardField` | **NEXT** |
| **Phase 2** | `MOD-2.2` Canonical OMS + Amazon/Flipkart/Shopify | `SalesOrder`, `MarketplaceIntegration`, `MarketplaceOrder`, `OrderTrackingDrawer` | **NEXT** |
| **Phase 2** | `MOD-2.3` Multi-Warehouse & Serialized Inventory | `InventoryItem`, `StockBatch`, `StockMovement`, `DefectiveProduct`, `SalesReturn`, `ProductReplacement` | **NEXT** |
| **Phase 2** | `MOD-2.4` GST Billing, Invoicing & Deliveries | `Invoice`, `ProductDelivery`, `ManualInvoice`, `Payment`, `Refund` | **NEXT** |
| **Phase 2** | `MOD-2.5` Field Installations & Support Tickets | `WorkOrder`, `Installation`, `SupportTicket`, `Complaint` | **NEXT** |
| **Phase 3** | `MOD-3.1`–`3.3` HRIS, Face/Geofence Attendance, Leave & Payroll | `Employee`, `Attendance`, `LeaveRequest`, `SalaryStructurePolicy`, `PayRun`, `Payslip` | **PLANNED** |
| **Phase 3** | `MOD-3.4`–`3.6` Procurement, Expenses & General Ledger | `Vendor`, `PurchaseOrder`, `VendorBilling`, `Expense`, `BranchExpense`, `LedgerAccount`, `Journal` | **PLANNED** |
| **Phase 4** | `MOD-4.1`–`4.5` GPS/IoT Telemetry, SaaS/AMC, IT SDLC, Legal, Workflows | `TelemetryEvent` (`emp_telemetry`), `Device`, `SIM`, `Subscription`, `Project`, `Contract`, `WorkflowDefinition` | **PLANNED** |

---

## 8. Complete RocketSales Modules & 100% Traceability Matrix

Every single RocketSales backend model, route, and frontend view is explicitly mapped below into the new **Next.js + MongoDB** platform so zero functionality is lost:

| RocketSales Section | All RocketSales Modules, Models & Frontend Views | Target EMP Module(s) |
| :--- | :--- | :--- |
| **1. Roles, Hierarchy & Auth** | `spradmin.js` (Superadmin `role: 1`), `Company.js` (`role: 2`, `subscriptionLimits`), `Branch.js` (`role: 3`, `GSTIN`, `taskCompletionConfig`, Shopify/Meta keys), `Supervisor.js` (`role: 4`), `Salesman.js` (`role: 5`, `technicianType: INHOUSE \| 3RD_PARTY`, `tokenVersion`, `faceEncodingId`), `User.js`, `profile.js`, `CompanyModulePermission.js`, `AuditLog.js`, `Permission.jsx`, `ProfileTab.js`, `IntegrationsTab.js`, `Settings.js` | `MOD-1.1` (Standalone Identity & Credentials), `MOD-1.2` (Org/Hierarchy), `MOD-1.3` (Policy Engine), `MOD-1.4` (Audit), `Sec 4` (Hierarchy Auth) |
| **2. Reports Section (`ReportMange/`)** | `DistanceReport.js` (`/distance`, `/distancedaywise`), `SalesmanTaskReport.js` (`/taskreport`), `TaskReport.jsx`, `CheckInCheckOut.jsx`, `TrackingHistory.jsx` (`/historyreports`, `/history/report`), `QRreport.jsx`, `AttendanceReport.jsx` (`/attendance/track/report`, `/attendance/detailed-report`), `FinancialReports.jsx`, `PolicyReport.jsx` (`/superadmin/company-branch-policy-report`), `EmployeeDetail.js`, `Inventory.js`, `ExcelExporter.jsx`, `PDFExporter.js` | `MOD-1.7` (Executive Dashboard & PDF), `MOD-3.6` (Financial Reports), `MOD-4.1` (Distance & Tracking Reports), `MOD-4.5` (Custom BI) |
| **3. Management: Operations, Tasks & Collaboration** | `Task.js` (`TaskManagement`), `DailyReport.js`, `qrcode.js` (`ManageQrCode`), `qrcodeQuestion.js` (`ManageQrQuestion`), `ScanLog.js`, `Notes.js`, `ToDoList.js`, `Reminder.js`, `CalanderReminder.js`, `Appointment.js`, `MedicalAppoinement.jsx`, `TodayAppoinement.jsx`, `WorkPad.jsx`, `Collaboration.jsx`, `ShopManagement.js`, `ClientConfermation.js`, `ClientInformation.js`, `ClientDetails.jsx`, `Feedback.js`, `Notification.js`, `clientStatusUpdater.js` (cron), `reminderCron.js` | `MOD-1.6` (Tasks, QR Checkpoints, Notes, To-Dos, Reminders, Appointments), `MOD-1.5` (Clients & Confirmations) |
| **4. Management: HRMS, Attendance & Payroll** | `Attendence.js` (`Attendance1`), `ManualAttendance`, `AttendancePolicy.js`, `AttendanceTrack.js`, `LeaveRequest.js` (`SalesmanLeaveRequest`, `ApproveRequest`, `DeniedRequest`), `Holiday.js` (`Holidays`, `NewHoliday`, `TableHoliday`), `CompanyCalendar.js`, `UserEmbeddings.js` (FastAPI Face Recognition Attendance), `SalesmanDocument.js`, `importSalesmanRoute`, `HrSection.jsx` (`Recruitment.jsx`, `Shifts.jsx`, `Training.jsx`, `PerformanceHr.jsx`), `SalaryStructurePolicy.js` (`CompanyPolicy`), `payrollTrack.js` (`PayrollTrack`), `SupervisorPayroll.js`, `Payrole.jsx` (Payroll & TDS), `SalesmanPayroll.jsx` | `MOD-1.4` (Holidays/Calendar), `MOD-3.1` (HRIS, Recruitment, Onboarding, Docs), `MOD-3.2` (Attendance, Shifts, Face Auth, Leave), `MOD-3.3` (Payroll, TDS/PF/ESI/PT, Performance) |
| **5. Inventory Section (`InventoryManagement/`)** | `InventoryItem.js` (`standardValues`/`customValues`), `InventoryType.js`, `InventoryTypeConfig.js`, `StandardField.js`, `ProductFormConfig.js` (`CustomFormBuilder`), `ProductData.js` (`ProductList`), `ProductType.js`, `ProductCollection.js`, `ProductVariant.js`, `PricingRule.js`, `BranchProduct.js`, `StockBatch.js`, `StockMovement.js` (`In`/`Out`/`Transfer`), `ReorderRequest.js`, `DefectiveProduct.js` (`DefectiveInventory`), `SalesReturn.js`, `ProductReplacement.js`, `InventoryXLRoutes` (Excel bulk import), `ShopifyIntegration.jsx` (`shopifyService.js`, `shopifyWebhookController.js`) | `MOD-2.1` (Dynamic Catalog & CPQ), `MOD-2.2` (Shopify Sync), `MOD-2.3` (Multi-Warehouse Stock, Batches, Defective & RMA) |
| **6. Bill, Orders & Procurement (`ManageOrder/`)** | `Order.js` (`OrderList`, `Pending-order-list`), `Invoice.js` (`Invoice.jsx`, `InvoicePrint.jsx`, `OrderSummaryPDF.jsx`, `ScannerInput.jsx`), `manualnvoice.js` (`ManualInvoice.jsx`), `ProductDelivery.js` (`ProductDetails.jsx`, `macIds`, `installationImage`), `Installation.js`, `Vendor.js` (`VendorManagement.jsx`), `VendorBilling.js` (`VendorBillingForm.jsx`, `VendorDetails.jsx`), `PO.js` (Purchase Order), `ProductSalesAnalytics.jsx` (top-clients, top-debtors) | `MOD-2.2` (Canonical OMS + Marketplaces), `MOD-2.4` (GST Invoices, Deliveries, Manual Invoices), `MOD-2.5` (Installations), `MOD-3.4` (Procurement/PO/Vendor Billing) |
| **7. Expense Section (`ExpenseMange/`)** | `Expence.js` (`SalesmanExpenceManagement.jsx`, `ManualExpense.js`, `billDoc` upload, `Pending`/`Approved`/`Rejected`), `ExpenceType.js` (`ExpenceType.jsx`), `BranchExpense.js` (`BranchExpenseManagement.jsx`, `paymentHistory[]`, `purchaseBillId` link) | `MOD-3.5` (Employee & Branch Expenses), `MOD-3.6` (GL & Reconciliation) |
| **8. Leads & Social Media Connection** | `LeadGen.js` (`LeadGenRoute`), `MetaIntegration.js`, `metaPageModel.js` (`metaPageRoutes`, `metaLeadWebhookRoutes` for Facebook & Instagram Lead Ads), `leadExcelTemplateRoutes`, `leadExcelUploadRoutes` | `MOD-1.5` (Omnichannel CRM, Meta FB/IG Webhooks, Excel Import) |
| **9. GPS / IoT, SaaS Services & Chat/Support** | `LiveData.js` (`db2` GPS telemetry), `liveTracking/*` (`LiveMap.jsx`), `Geofence.js`, `OverSpeed.js`, `AlertConfig.js`, `ServiceInventoryModelFolder/` (`SoftwareService.js`, `ServiceInventory.js`, `Package.js`, `Subscription.js`, `Billing.js`, `InvoiceCounter.js`), `ChatMessage.js` (`chatBox.js`, `chatBotAIController.js`, `ChatBot.js`), `RaiseTicket.js` (`RaisedTicket.jsx`, `AnsweredTicket.jsx`), `TicketType.js`, `Complain.js`, `HelpSupp.js` | `MOD-2.5` (Support Tickets & Complaints), `MOD-4.1` (GPS/IoT Telemetry, Geofence, Overspeed), `MOD-4.2` (SaaS Subscriptions & AMC), `MOD-4.5` (AI Chat/Assistant) |

---

## 9. How Every Module Works (AI-Ready Implementation Specification)

> **Instruction for AI Coding Agents:** Implement every module below using Next.js App Router (TypeScript), `guardApiRoute()` on every Route Handler, `ServerDataTable` / `DataTable` with SSR `page`/`limit` pagination, `InfiniteFilterBox` for dropdown filters, and Mongoose models on `emp_core` (or `emp_telemetry` for GPS/IoT).

1. **Standalone Identity, Credentials & Hierarchy Auth (`MOD-1.1` — DONE):**
   - **Flow:** User submits `{ email/username, password }` to `POST /api/v1/auth/login`. Backend verifies `emp_core.User` (`bcrypt` password compare, active status, and `tokenVersion`), loads the user's active `Assignment`s → `Position` → `OrgUnit` → `LegalEntity` → `Tenant` hierarchy from `emp_core`, mints an HTTP-only `emp_session` cookie, and syncs `useAuthStore` on the client. Credential creation follows the department cascade (`Super Admin → Director/MD → CEO → C-Suite/Dept Heads → Managers → Leads → Staff`) with strict downward-only scope enforcement.
2. **Dynamic Org Hierarchy (`MOD-1.2` — DONE):**
   - **Flow:** `Tenant` → `LegalEntity` → `OrgUnit` (arbitrary depth `HOLDING`..`TEAM`) → `Position` → `ReportingEdge` (`PRIMARY`/`DOTTED`/`PROJECT`) → `Assignment` (effective-dated). `validateOrgUnitParent` & `validateReportingEdge` walk the graph to block cycles before saving. All org units and hierarchy assignments are created and managed natively in `emp_core`.
3. **RBAC + ABAC + ReBAC Policy Engine (`MOD-1.3` — DONE):**
   - **Flow:** Every API calls `guardApiRoute(req, { resourceType, action, recordContext })` → `evaluatePolicy()` checks: (1) Maker-Checker (`createdBy !== userId` for `approve`/`refund`/`pay`), (2) Active `Delegation` (`validFrom <= now < validTo`), (3) Per-user `GrantOrDeny` (`DENY` overrides `ALLOW`), (4) Role `Policy` + ABAC conditions (`eq`/`neq`/`lte`/`gte`/`in`), (5) Superadmin fallback, (6) Default Deny. Masks sensitive fields via `fieldMasker` and logs `AuditEvent` (`correlationId`).
4. **Immutable Audit & Master Data (`MOD-1.4` — DONE):**
   - **Flow:** `AuditEvent` is append-only (`createdAt` only). `Holiday`, `CompanyCalendar`, and `NumberSequence` (`prefix + padded nextNumber`) power attendance, leave, and document numbering.
5. **Omnichannel CRM & Meta Lead Ads (`MOD-1.5` — DONE):**
   - **Flow:** `POST /api/v1/crm/leads` & `POST /api/v1/webhooks/meta` run `createOrDeduplicateLead()`: checks `metaLeadId`, `clientPhone`, or `clientEmail` to prevent duplicates, computes `score` (`0–100`), sets 4-hour `slaDueAt`, and enters pipeline (`NEW → QUALIFIED → OPPORTUNITY → DEMO → QUOTATION → NEGOTIATION → WON | LOST`).
6. **Field Tasks & QR Checkpoints (`MOD-1.6` — DONE):**
   - **Flow:** `Task` stores `proofConfig: { requireImage, requireAudio, requireVideo }`, `priority`, and `status` (`PENDING → IN_PROGRESS → COMPLETED | OVERDUE | CANCELLED`). `QrCheckpoint` stores `code`, `locationName`, and `questions[]`; field scans append to `ScanLog` with GPS coordinates and answers.
7. **Director & CEO Executive Dashboard & PDF (`MOD-1.7` — DONE):**
   - **Flow:** `getExecutiveDashboardData()` queries `emp_core` (`SalesOrder`, `MarketplaceOrder`, `ProductDelivery`, `Invoice`, `Payment`, `Expense`, `BranchExpense`, `Lead`, `Task`) for the selected date, separating Booked Sales, Invoiced Revenue, Cash Collected, Expenses, and Net Cash. `POST /api/v1/dashboards/executive/export` logs `action: "export"` in `AuditEvent` and returns verified data for monochrome `jspdf` + `jspdf-autotable` PDF download.
8. **Dynamic Product Catalog & CPQ (`MOD-2.1` — NEXT):**
   - **Flow:** Admin defines `InventoryTypeConfig` + `StandardField` + custom fields (Form Builder). Products (`Product`, `ProductVariant`, `ProductCollection`) link to `PriceBook` and `PricingRule` (region/channel/volume discounts). `Quote` enforces discount approval thresholds via `ApprovalDefinition` before converting to `SalesOrder`.
9. **Canonical OMS, Amazon SP-API, Flipkart & Shopify (`MOD-2.2` — NEXT):**
   - **Flow:** `MarketplaceIntegration` stores AES-256-CBC encrypted `clientSecret`/`refreshToken`. Sync workers fetch Flipkart `/sellers/v3/orders/search` and Amazon SP-API `/orders/v0/orders` (using Redis token cache) plus Shopify webhooks (raw-body HMAC). All orders normalize into `MarketplaceOrder` / `SalesOrder` with 8-state `fulfillmentStatus` + `statusHistory[]`, reserve stock, and feed `todayRevenue`/`dailyTrends` (excluding `CANCELLED_RETURN`) into `/dashboard`.
10. **Multi-Warehouse & Serialized Inventory (`MOD-2.3` — NEXT):**
    - **Flow:** Every stock change runs inside a MongoDB ACID transaction (`session.withTransaction()`), updating `InventoryItem` / `StockBatch` / `WarehouseBin` and appending an immutable `StockMovement` (`In` | `Out` | `Transfer`, `sourceType`: `VENDOR_BILL`, `CUSTOMER_DELIVERY`, `SALES_RETURN`, `PRODUCT_REPLACEMENT`, `MANUAL_ADJUSTMENT`). `DefectiveProduct` & `SalesReturn` handle RMA/replacements.
11. **GST Billing, Invoicing & Deliveries (`MOD-2.4` — NEXT):**
    - **Flow:** `SalesOrder` / `ProductDelivery` generates `Invoice` using `NumberSequence`, computing CGST/SGST/IGST by state/HSN, recording `macIds` & `installationImage`. `Payment` & `ManualInvoice` track Cash/UPI/Card/Bank receipts; `Refund` enforces maker-checker approval.
12. **Field Installations & Support Tickets (`MOD-2.5` — NEXT):**
    - **Flow:** Paid/dispatched orders create `WorkOrder` / `Installation` assigned to `INHOUSE` or `3RD_PARTY` technicians; geotagged photo proof completes installation and triggers GPS/SaaS activation. `SupportTicket` / `Complaint` track SLAs, escalations, and CSAT.
13. **HRIS, Attendance (Biometric/Geofence/Face) & Payroll (`MOD-3.1`–`3.3` — PLANNED):**
    - **Flow:** `Employee` holds multi-entity `Assignment`s and `SalesmanDocument`s. Daily `Attendance` ingests biometric webhooks, geofenced mobile punches, and FastAPI Face Recognition (`UserEmbeddings`), reconciled against `AttendancePolicy` & `Holiday`. Approved `LeaveRequest` + `AttendanceTrack` flow into `PayRun` (`SalaryStructurePolicy` with configurable PF/ESI/PT/TDS), generating policy-masked `Payslip`s after maker-checker lock.
14. **Procurement, Expenses & General Ledger (`MOD-3.4`–`3.6` — PLANNED):**
    - **Flow:** `PurchaseRequisition → RFQ → PurchaseOrder → GoodsReceipt (GRN/QC) → VendorBilling (3-Way Match) → Payment` triggers `VENDOR_BILL` stock-in. Employee `Expense` & `BranchExpense` (with installment `paymentHistory[]`) validate policy caps and require maker-checker approval. Every posted Invoice, VendorBill, Expense, Payment, and PayRun writes balanced debit/credit `JournalLine` entries to `Journal` (`LedgerAccount`, `CostCenter`), powering P&L, Balance Sheet, Cash Flow, and Period Locks.
15. **GPS/IoT Telemetry, SaaS/AMC, IT SDLC & GitHub, Legal & Workflows (`MOD-4.1`–`4.5` — PLANNED):**
    - **Flow:** Standalone Socket.IO/SSE worker ingests GPS/IoT pings into `emp_telemetry.TelemetryEvent`, evaluates `Geofence` / `OverSpeed` / `AlertConfig`, and aggregates daily distance to `emp_core`. `Subscription` & `Package` manage GPS/SaaS renewals & AMC. IT SDLC (`Project → Sprint → Issue → Release → Incident`) integrates with **GitHub Webhooks/API** (`push`, `pull_request`, `workflow_run`, `release`) mapped to `Employee` (`githubUsername`), tracking commits pushed, lines changed, PRs merged, reviews, CI/CD status, and sprint task completion—surfacing directly in the **Director / CEO Dashboard (`/dashboard`)** & tech staff rankings. Legal (`Contract`, `Tender`, `RiskRegister`, `DSAR`) and No-Code `WorkflowDefinition` (BullMQ + Dead-Letter Queue) complete the platform.

---

## 10. Enterprise SRS Governance, State Machines & Acceptance Scenarios

### 10.1 Tenant Configuration Examples (Not Hard-Coded)
- Supports **Credence Tracker**, **ParentsEye**, **Rocket Sales Tracker**, **AIS-140**, **e-Patrolling**, and **ATHHLETICAA** as configurable `Tenant` / `Brand` / `LegalEntity` profiles (school buses, vehicle tracking, police patrols, government fleets, consumer wearables, field sales).

### 10.2 All 7 Mandatory Workflow State Machines
Every state transition requires configurable guard conditions, authorized actors, SLAs, notifications, reversals, and immutable `AuditEvent` history:
1. **Revenue:** `Lead → Qualify → Opportunity → Quote → Approval → Order → Invoice → Collection → Renewal`
2. **Marketing:** `Campaign → Lead Capture → Attribution → Routing → Task → Follow-up → Conversion Reporting`
3. **Procurement:** `PR → RFQ → PO → Receipt/QC → Three-Way Match → Vendor Payment`
4. **Fulfillment & IoT:** `Order → Reserve Inventory → Dispatch → Installation → Activation → Service → RMA`
5. **HRMS:** `Hiring → Offer → Onboarding → Attendance/Leave → Payroll → Appraisal → Offboarding`
6. **Engineering:** `Requirement → Backlog → Sprint → PR → QA → UAT → Release → Monitoring → Incident`
7. **Expense:** `Expense → Policy Validation → Approval (Maker-Checker) → Payment → Reconciliation`

### 10.3 Integration Policy & India Readiness
- **Integration Adapter Contract:** Every connector (Meta/FB/IG, WhatsApp Business, Google Ads, Email, Telephony, LinkedIn where permitted, Amazon, Flipkart, Myntra, Payment Gateways, Banks, Biometric/Payroll Devices, Shipping, SMS, GST/Tax Providers, GitHub/GitLab, CI/CD, GPS/IoT) must document API availability, OAuth/scopes, webhooks vs. polling, rate limits/quotas, error recovery/retries, and **mock adapters** when credentials are absent. Never fabricate unsupported social-platform API capabilities.
- **India Readiness:** GST (CGST/SGST/IGST, HSN/SAC), Credit/Debit Notes, TDS/TCS, e-Invoicing/e-Way Bill provider hooks, and PF/ESI/PT/TDS payroll rules are **admin-configurable** and require qualified CA/legal review before claiming statutory compliance.

### 10.4 Mandatory Acceptance Scenarios (Quality Gates)
1. Super Admin creates a new legal entity, department, position, custom role, and manager hierarchy **without code changes**.
2. One employee holds two positions with different scopes and sees only authorized data.
3. Sales lead arrives from a permitted social connector, is deduplicated, assigned, converted, and tied to order revenue.
4. Marketplace order imports, reserves serial-numbered stock, dispatches, invoices, and reconciles fees/refunds.
5. Technician receives only assigned work order, completes geotagged proof, and activates GPS subscription.
6. Employee attendance and approved leave flow into payroll; payslip is visible only to the employee and authorized payroll staff.
7. CEO sees consolidated revenue, CFO sees reconciled books, CTO sees releases, COO sees installation SLAs; each sees no prohibited fields.
8. Approver cannot approve own payment (maker-checker), and temporary delegation expires automatically.
9. `AuditEvent` shows the exact reason for denied API access; Tenant A cannot access Tenant B even by guessed IDs.
10. Finance dashboards reconcile with posted `Journal` / `LedgerAccount` and explicitly separate **Booked Sales** from **Recognized Revenue** and **Cash Collected**.
