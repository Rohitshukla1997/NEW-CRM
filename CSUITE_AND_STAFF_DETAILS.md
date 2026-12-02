# C-Suite, Department Heads & Staff — Detailed Role & Module Matrix

> **Provisioning Flow:** `Super Admin` → `Director / MD` → `CEO` → `C-Suite & Department Heads` → `Managers / Team Leads` → `Department Staff / Field / Interns`  
> **Reference:** [MASTER_PROJECT_BLUEPRINT.md](file:///d:/CRM%20NEW/MASTER_PROJECT_BLUEPRINT.md) | [DEPARTMENT_ROLES_MODULES.md](file:///d:/CRM%20NEW/DEPARTMENT_ROLES_MODULES.md)

---

## 1. C-Suite Detailed Modules, Dashboards & Downward Provisioning

### 1.1 COO (Chief Operating Officer) — Operations, Fulfillment & Service
- **Provisioned By:** `CEO`
- **Can Create / Provision Downward:** `Operations Director`, `Regional Operations Manager`, `Installation Manager`, `Service Manager`, `Procurement Head`, `Warehouse Manager`, `Field Supervisor`, `Dispatch Coordinator`, `Technician`, `Support Lead`, `L1/L2/L3 Support`, `NOC Operator`, `Fleet/Logistics Coordinator`, `Quality Inspector`
- **Sidebar & Modules:**
  - `MOD-1.6` Field Tasks, To-Dos & QR Checkpoints (`/operations/tasks`, `/operations/qr`)
  - `MOD-2.2` Canonical OMS & Marketplace Fulfillment (`/orders/*`)
  - `MOD-2.3` Multi-Warehouse & Serialized Inventory (`/inventory/*`)
  - `MOD-2.5` Field Installations & Support Tickets (`/operations/installations`, `/support/tickets`)
  - `MOD-4.1` GPS/IoT Fleet & Device Diagnostics (`/telemetry/live`)
- **Dashboard KPIs:** Operational SLAs, installation backlog, order cycle time, service breaches, branch capacity, technician completion ranking, and low-stock alerts.
- **Restrictions:** No unrestricted employee salary visibility; no general ledger posting.

### 1.2 CTO / CIO / CISO — Engineering, IT SDLC & Security
- **Provisioned By:** `CEO`
- **Can Create / Provision Downward:** `Engineering Director`, `Software Architect`, `Engineering Manager`, `Tech Lead`, `Frontend/Backend/Full-stack/Mobile Developer`, `QA Lead`, `Manual/Automation QA`, `DevOps/SRE`, `Cloud Engineer`, `DBA`, `Data Engineer`, `UI/UX Designer`, `Scrum Master`, `Release Manager`, `Technical Writer`, `Security Administrator`, `SOC Analyst`
- **Sidebar & Modules:**
  - `MOD-4.3` IT Engineering & SDLC (`Portfolio → Project → Epic → Sprint → Task → Bug/TestCase`) (`/engineering/*`)
  - **GitHub Delivery & Code Sync:** Repo connections, developer commits, lines added/deleted, PRs merged, code reviews, CI/CD build status, and release approvals
  - `MOD-1.4` Audit Logs & Security Console (`CISO` / `Security Admin`) (`/org/audit`)
- **Dashboard KPIs:** Engineering throughput, sprint velocity, developer GitHub leaderboard, PR turnaround, CI/CD pass rate, uptime, incidents/RCA, vulnerabilities, and access risk.
- **Restrictions:** No finance payouts by default; production deploys require QA + Security approval gates.

### 1.3 CFO — Finance, Accounting, Tax & Authorized Payroll
- **Provisioned By:** `CEO`
- **Can Create / Provision Downward:** `Finance Controller`, `Accounts Manager`, `Accountant`, `AP/AR Executive`, `Billing Executive`, `Tax/GST Specialist`, `Treasury`, `Collections Executive`, `Payroll Specialist`, `Financial Analyst`
- **Sidebar & Modules:**
  - `MOD-2.4` GST Billing, `ManualInvoice`, Payments & Maker-Checker Refunds (`/billing/*`)
  - `MOD-3.4` Vendor Billing (3-Way Match) & Procurement Payments (`/procurement/*`)
  - `MOD-3.5` Employee & Branch Expense Approvals (`/expenses/*`)
  - `MOD-3.6` General Ledger, Journals, Bank Reconciliation, P&L, Balance Sheet, Cash Flow & Period Locks (`/finance/*`)
  - `MOD-3.3` Authorized Payroll Disbursement & Statutory Rules (`PF/ESI/PT/TDS`) (`/hr/payroll`)
- **Dashboard KPIs:** P&L, cash flow, cash runway, budget vs. actual, AR/AP aging, GST/tax liabilities, payroll burden, and margin by product/channel/region.
- **Restrictions:** **Maker-Checker** strictly prevents CFO from approving own reimbursement, payment, or bank detail change.

### 1.4 CSO (Chief Sales Officer) & CMO (Chief Marketing Officer) — Revenue & Growth
- **Provisioned By:** `CEO`
- **Can Create / Provision Downward:**
  - **CSO:** `Sales Director`, `Regional/Zonal/Area Manager`, `Territory Manager`, `Key Account Manager`, `BDM/BDE`, `Inside Sales`, `Channel/Dealer Manager`, `Presales`, `Sales Operations`, `Sales Analyst`
  - **CMO:** `Marketing Director`, `Brand Manager`, `Growth/Performance Marketer`, `SEO Specialist`, `Content/Social Manager`, `Campaign Manager`, `Designer`, `Event Manager`, `Marketing Analyst`
- **Sidebar & Modules:**
  - `MOD-1.5` Omnichannel CRM, Meta/WhatsApp/Google/Web Lead Intake, Deduplication, Scoring & Pipeline (`/dashboard/leads`, `/dashboard/contacts`)
  - `MOD-2.1` Product Catalog, PriceBooks, Pricing Rules & CPQ Quotes (`/catalog/*`, `/crm/quotes`)
  - `MOD-2.2` Social + Shopping Platforms (Amazon/Flipkart/Myntra/Shopify) + Manual Sales Revenue (`/executive/channels`)
- **Dashboard KPIs:** Total pipeline, conversion funnel, quota attainment, CAC, campaign ROAS, sales velocity, lead source quality, and sales rep leaderboard.
- **Restrictions:** Discount overrides above cap require approval; no general ledger posting or HR payroll access.

### 1.5 CHRO (Chief Human Resources Officer) — Workforce, Attendance & Payroll
- **Provisioned By:** `CEO`
- **Can Create / Provision Downward:** `HR Director`, `HRBP`, `Recruiter`, `HR Operations`, `Attendance/Leave Admin`, `L&D`, `Performance Manager`, `Office Administrator`, `Facilities`, `Travel Desk`
- **Sidebar & Modules:**
  - `MOD-3.1` HRIS, Recruitment/ATS, Onboarding, Employee Master & Documents (`/hr/employees`, `/hr/recruitment`)
  - `MOD-3.2` Biometric/Geofence/Face Attendance, Shifts, Holidays & Leave Approvals (`/hr/attendance`, `/hr/leave`)
  - `MOD-3.3` Payroll Runs, `SalaryStructurePolicy`, Payslips, OKRs & Appraisals (`/hr/payroll`, `/hr/performance`)
- **Dashboard KPIs:** Headcount, hiring funnel, daily attendance %, leave balance, attrition rate, compensation budgets, and appraisal completion.
- **Restrictions:** Payroll runs require Maker-Checker lock; salary/bank fields masked for non-payroll roles.

### 1.6 CPO (Product), CLO (Legal), CCO (Compliance), CXO & Chief Procurement Officer
- **CPO (Product):** Owns `MOD-2.1` Product Catalog/SKUs/Bundles & `MOD-4.3` Product Roadmap/Epics.
- **CLO / CCO (Legal & Compliance):** Owns `MOD-4.4` Contracts, NDAs, Tenders, Risk Register, CAPA, DSAR & Compliance Calendar.
- **CXO (Customer Experience):** Owns `MOD-2.5` Support SLAs/CSAT/NPS & `MOD-4.2` SaaS Onboarding/Renewals/Churn.
- **Chief Procurement Officer:** Owns `MOD-3.4` PR → RFQ → PO → GRN/QC & Vendor Management.

---

## 2. Manager, Team Lead & Staff Tier (Department-Scoped)

| Tier | Typical Roles | Data Scope (`evaluatePolicy`) | Can Create Users? | Key Daily Actions |
| :--- | :--- | :--- | :--- | :--- |
| **Department Head / VP / GM** | `Sales Director`, `Engineering Director`, `HR Director`, `Finance Controller`, `Operations Director` | `department` / `branch` / `region` | Yes — Managers, Leads & Staff **inside own department** | Approve budgets/discounts/leave, review department KPIs & staff rankings |
| **Manager** | `Sales Manager`, `Engineering Manager`, `Warehouse Manager`, `Accounts Manager`, `Installation Manager` | `assigned team` / `branch` / `reporting tree` | Yes — Team Leads & Staff **inside own team** (if policy-granted) | Assign leads/tasks/work orders, approve leave/expenses within cap, track team SLAs |
| **Team Lead / Supervisor** | `Tech Lead`, `Scrum Master`, `Support Lead`, `Field Supervisor`, `QA Lead` | `assigned team` / `direct reports` | No (unless explicitly delegated) | Code reviews, sprint tracking, daily field dispatch, QA signoff, L2 escalations |
| **Individual Contributor / Staff** | `BDM/BDE`, `Inside Sales`, `Developer`, `Technician`, `Accountant`, `Helpdesk Agent`, `Storekeeper` | `self` / `explicit records` | No | Work assigned leads/deals, push GitHub PRs, complete QR/installations, log expenses |

---

## 3. Unified Login & Role-Scoped Routing Flow
1. Every user (from `Super Admin` and `CEO` down to `Technician` and `BDE`) signs in at **`/`**.
2. Backend verifies credentials in `emp_core.User` (`bcrypt`) and resolves `Assignment` → `Position` → `OrgUnit` → `Department` → `Role` → `Policy`.
3. Upon login, `/dashboard` renders the user's **role-appropriate workspace** and filters the dark-navy `#1e2330` sidebar to show **only** the modules permitted for their role and department.

---

## 4. Detailed Operational Modules Across Roles (Task Management, Inventory & All Modules)

### 4.1 Task Management, To-Dos, Reminders & QR Checkpoints (`MOD-1.6`)
- **Who Uses It:** All Departments (Sales follow-ups, Field Operations/Technicians, Engineering sprints, Finance/HR checklists, Admin).
- **Capabilities:**
  - Create & assign tasks with priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), due dates, and SLA timers (`PENDING → IN_PROGRESS → COMPLETED | OVERDUE | CANCELLED`).
  - Configurable proof requirements (`proofConfig`: photo, audio, video, GPS location).
  - **QR Checkpoints & Scan Logs:** Field staff/guards/technicians scan location QR codes (`QrCheckpoint`), answer verification questions, and log GPS-stamped `ScanLog`s.
  - Personal `ToDoList`, `Reminder`s, `Appointment`s, and `Notes` — completion metrics feed directly into the **Director/CEO Staff Ranking Leaderboard**.

### 4.2 Inventory, Multi-Warehouse & Serialized Stock (`MOD-2.3`)
- **Who Uses It:** `COO`, `Procurement Head`, `Warehouse Manager`, `Storekeeper`, `Inventory Controller`, `Returns/RMA Specialist`, `Asset Manager`, `Technician` (allocated field stock).
- **Capabilities:**
  - **Multi-Warehouse & Bins:** Track stock across main warehouses, branches, and `WarehouseBin`s.
  - **Serialized / IMEI / MAC Tracking:** Track individual GPS/IoT devices, SIMs (`ICCID`), `macIds`, and `StockBatch`es with warranty & expiry.
  - **ACID Stock Movements:** Every `In`, `Out`, and `Transfer` (`VENDOR_BILL`, `CUSTOMER_DELIVERY`, `SALES_RETURN`, `PRODUCT_REPLACEMENT`, `MANUAL_ADJUSTMENT`) runs inside a MongoDB transaction.
  - **Reorder, Defective & RMA:** Automated `ReorderRequest` alerts on low stock, `DefectiveProduct` quarantine, `SalesReturn`, `ProductReplacement`, and company `Asset` allocation/return on exit.

### 4.3 Billing, GST Invoicing, Manual Invoices & Payments (`MOD-2.4` + `MOD-3.4`)
- **Who Uses It:** `CFO`, `Finance Controller`, `Accounts Manager`, `Billing Executive`, `AP/AR Executive`, `Tax/GST Specialist`, `Collections Executive`, `Sales` (manual sales), `Procurement` (vendor bills).
- **Customer & GST Invoicing (`Invoice`, `ManualInvoice`):**
  - Auto-generates numbered GST invoices (`NumberSequence`) from `SalesOrder`, `MarketplaceOrder`, or `ProductDelivery`, plus standalone **`ManualInvoice`** for direct/offline/B2B & branch sales.
  - **Tax & India Readiness (Configurable):** State-wise **CGST / SGST / IGST**, **HSN/SAC** codes, **Credit Notes / Debit Notes**, TDS/TCS, and **e-Invoicing / e-Way Bill** provider hooks.
  - **Print & Export:** Printable GST Tax Invoice PDF & Order Summary PDF with `correlationId` audit tracking.
- **Delivery & Serial Mapping (`ProductDelivery`):**
  - Records dispatched `macIds` / serial numbers / IMEIs, `installationImage` proof, and delivery confirmation linked to the invoice.
- **Payments, Collections & Maker-Checker Refunds (`Payment`, `Refund`):**
  - Tracks **Cash, UPI, Card, Bank Transfer, and Cheque** receipts, partial payments, and AR aging (`30/60/90+` days).
  - **Refunds:** Enforced by **Maker-Checker** (creator cannot approve their own refund) and logged in `AuditEvent`.
- **Vendor Billing & 3-Way Match (`VendorBilling` — `MOD-3.4`):**
  - Reconciles `PurchaseOrder` ↔ `GoodsReceipt (GRN/QC)` ↔ `VendorInvoice` before approving vendor payment batches.

### 4.4 HRMS, Attendance (Biometric/Geofence/Face), Leave & Payroll (`MOD-3.1`–`MOD-3.3`)
- **Who Uses It:** `CHRO`, `HR Director`, `HRBP`, `Recruiter`, `HR Operations`, `Attendance/Leave Admin`, `L&D`, `Performance Manager`, `Payroll Specialist`, `CFO` (authorized payroll disbursement), `Managers` (leave/appraisal approvals), and `All Staff` (ESS).
- **HRIS, Recruitment & Employee Lifecycle (`MOD-3.1`):**
  - End-to-end lifecycle: `ManpowerRequisition` → ATS/`Candidate` → Offer → Onboarding → Background Checks → Probation → Confirmation → Transfers/Promotions → Exit & Full-and-Final Settlement.
  - `Employee` master supporting multiple legal-entity `Assignment`s, job history, reporting chain, `SalesmanDocument`s & expiry alerts.
- **Attendance, Shifts & Leave (`MOD-3.2`):**
  - Ingests **biometric/device webhooks**, **geofenced mobile punches**, and **Face Recognition (`UserEmbeddings`)**, reconciled against `AttendancePolicy`, shifts/rosters, overtime, `Holiday`s, and `CompanyCalendar` (late marks, regularization & exceptions).
  - `LeaveRequest` accruals, carry-forward, compensatory off, leave balance tracking, and manager approval flow.
- **Payroll, Statutory Rules & Performance (`MOD-3.3`):**
  - `SalaryStructurePolicy` (CTC, earnings/deductions, reimbursements, loans/advances, arrears, bonuses, incentives) with configurable **PF / ESI / PT / TDS** rules.
  - `PayRun` with Maker-Checker lock, bank advice export, and **policy-masked `Payslip`s** (salary/bank details visible only to the employee, authorized payroll staff, and explicitly policy-granted executives—never automatically visible to all managers).
  - Performance goals/OKRs, appraisals, 1:1s, training/certifications (`L&D`), and Employee/Manager Self-Service (ESS/MSS).

### 4.5 All Remaining Platform Modules (End-to-End Coverage)

| Module ID | Module | Owners & Primary Roles | Core Capabilities |
| :--- | :--- | :--- | :--- |
| **MOD-1.5** | **Omnichannel CRM & Lead Management** | `CSO`, `CMO`, `Sales/Marketing Teams` | Web, Meta FB/IG, WhatsApp, Google Ads, CSV & manual leads; deduplication, scoring, 4-hr SLA, quotes & follow-ups |
| **MOD-2.1** | **Dynamic Product Catalog & CPQ** | `CPO`, `CSO`, `Sales Ops`, `Presales` | Hardware/software/subscription SKUs, bundles, custom form builder, `PriceBook`, regional/volume discounts & quote approvals |
| **MOD-2.2** | **Canonical OMS & Marketplaces** | `COO`, `Ecommerce Manager`, `Marketplace Operator` | Unified orders from Website, Amazon, Flipkart, Myntra, Shopify, POS & Manual Sales; 8-state fulfillment & fee reconciliation |
| **MOD-2.4** | **GST Billing, Invoicing & Payments** | `CFO`, `Billing/AP/AR Exec`, `Sales` | GST invoices (CGST/SGST/IGST, HSN/SAC), `ManualInvoice`, `ProductDelivery` (`macIds`/photo), Cash/UPI/Bank payments & Maker-Checker refunds |
| **MOD-2.5** | **Field Installations & Support Tickets** | `COO`, `Installation Manager`, `Technician`, `Support L1/L2/L3` | `INHOUSE`/`3RD_PARTY` work orders, geotagged install proof, omnichannel support tickets, SLAs, escalations & CSAT/NPS |
| **MOD-3.1** | **HRIS, Recruitment & Documents** | `CHRO`, `HRBP`, `Recruiter` | Manpower requisitions, ATS, onboarding, multi-entity assignments, employee documents & expiry reminders |
| **MOD-3.2** | **Attendance, Shifts & Leave** | `CHRO`, `Attendance Admin`, `Managers`, `All Staff` | Biometric, geofenced mobile punch, Face Recognition, shifts, holidays, leave accruals & manager approvals |
| **MOD-3.3** | **Payroll & Performance** | `CHRO`, `CFO`, `Payroll Specialist` | `SalaryStructurePolicy` (PF/ESI/PT/TDS), `PayRun`, policy-masked `Payslip`s, loans/advances, OKRs & appraisals |
| **MOD-3.4** | **Procurement & Vendor Billing** | `Procurement Head`, `Buyer`, `Accounts` | `PR → RFQ → PO → GRN/QC → VendorBilling (3-Way Match) → Payment` & supplier portal |
| **MOD-3.5** | **Employee & Branch Expenses** | `All Staff` (submit), `Managers/Finance` (approve) | Expense claims with bill upload, `BranchExpense` installments, policy caps & Maker-Checker approval |
| **MOD-3.6** | **General Ledger & Financial Close** | `CFO`, `Finance Controller`, `Accountant` | Chart of accounts, double-entry `Journal`, cost centers, bank reconciliation, P&L, Balance Sheet, Cash Flow & period locks |
| **MOD-4.1** | **GPS/IoT Telemetry & Live Tracking** | `COO`, `NOC Operator`, `Fleet Coordinator` | Time-series `emp_telemetry` pings, live map, `Geofence` & `OverSpeed` alerts, device/SIM diagnostics & distance reports |
| **MOD-4.2** | **SaaS Subscriptions, Licensing & AMC** | `CXO`, `Customer Success`, `Billing` | Tenant plans, seats/licenses, feature entitlements, SIM/device renewals, AMC reminders & usage metering |
| **MOD-4.3** | **IT Engineering, SDLC & GitHub** | `CTO`, `Eng Manager`, `Developers`, `QA`, `DevOps` | `Portfolio → Project → Epic → Sprint → Task → Bug`, **GitHub code/PR/CI/CD sync**, releases & incidents |
| **MOD-4.4** | **Legal, Compliance & Risk** | `CLO`, `CCO`, `Legal Counsel`, `Risk Manager` | Contracts, NDAs, tenders, policy/risk registers, CAPA, DSAR & board action tracker |
| **MOD-4.5** | **No-Code Workflows & Custom BI** | `Super Admin`, `CTO`, `Analysts` | Visual workflow builder (triggers, approvals, webhooks, BullMQ + DLQ), custom report builder & scheduled digests |
