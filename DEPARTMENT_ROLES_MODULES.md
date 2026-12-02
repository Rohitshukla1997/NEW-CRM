# C-Suite, Department Heads, Managers & Staff — Modules & Roles Doc

> **Position in Cascade:** Provisioned by **CEO** (`DIRECTOR_CEO_MODULES.md`) → **C-Suite & Department Heads** provision **VPs / GMs → Managers → Team Leads → Staff / Field / Interns** downward within their own department & reporting tree.  
> **Reference:** [MASTER_PROJECT_BLUEPRINT.md](file:///d:/CRM%20NEW/MASTER_PROJECT_BLUEPRINT.md) | [MODULES_LIST.md](file:///d:/CRM%20NEW/MODULES_LIST.md) | [DIRECTOR_CEO_MODULES.md](file:///d:/CRM%20NEW/DIRECTOR_CEO_MODULES.md)

---

## 1. C-Suite Executive Roles (Provisioned by CEO)

| Role | Primary Dashboard & Modules | Allowed Scope | High-Risk Restrictions |
| :--- | :--- | :--- | :--- |
| **COO** | Operational SLAs, Installation Backlog (`MOD-2.5`), Field Tasks & QR (`MOD-1.6`), OMS Fulfillment (`MOD-2.2`), Branch Capacity | Operations, Service, Supply Chain & Branch teams | No unrestricted employee salary or ledger posting |
| **CTO / CIO / CISO** | Engineering Portfolio, Sprints & Releases (`MOD-4.3`), **GitHub Delivery & CI/CD**, Uptime/Incidents, Security/Audit (`MOD-1.4`) | Engineering, IT, Security & DevOps teams | No finance payouts by default; production deploys require QA/security gates |
| **CFO** | General Ledger, P&L, Balance Sheet, Cash Flow (`MOD-3.6`), GST/Tax (`MOD-2.4`), Budgets, AP/AR, Authorized Payroll (`MOD-3.3`) | Finance, Accounting, Tax & Treasury | Cannot self-approve own payment/reimbursement (Maker-Checker) |
| **CSO / CMO** | Omnichannel CRM (`MOD-1.5`), Sales Funnel, Social/Shopping/Manual Revenue (`MOD-2.2`), CPQ/Quotes (`MOD-2.1`), Campaign ROAS | Sales & Marketing departments | Discount caps enforced; no ledger posting or payroll access |
| **CHRO** | HRIS & Recruitment (`MOD-3.1`), Attendance & Leave (`MOD-3.2`), Payroll Runs (`MOD-3.3`), OKRs & Attrition | HR & Admin department | Payroll edits require Maker-Checker approval & lock |
| **CPO (Product)** | Product Catalog & CPQ (`MOD-2.1`), Product Roadmap/Epics (`MOD-4.3`), SaaS/GPS Product Adoption (`MOD-4.2`) | Product Management & Design | No finance payouts or raw PII exports |
| **CLO / CCO / CXO / CPO (Procurement)** | Contracts/Legal/Risk (`MOD-4.4`), Customer Health/CSAT (`MOD-2.5`), Procurement/Vendor Spend (`MOD-3.4`) | Legal, Compliance, Customer Success & Procurement | Scoped to respective department & approval thresholds |

---

## 2. Department-Wise Modules, Roles & Scopes

### 2.1 Sales Department
- **Roles:** `Sales Director`, `Regional / Zonal / Area Manager`, `Territory Manager`, `Key Account Manager`, `Business Development Manager / Executive (BDM/BDE)`, `Inside Sales`, `Channel / Dealer Manager`, `Presales`, `Sales Operations`, `Sales Analyst`
- **Modules:**
  - **Omnichannel CRM & Leads (`MOD-1.5`):** Capture & deduplicate leads (Meta, WhatsApp, Web, CSV, Manual), 4-hr SLA follow-up, pipeline stages (`New → Won/Lost`).
  - **CPQ, Quotes & Manual Sales (`MOD-2.1`, `MOD-2.2`, `MOD-2.4`):** Create quotes, apply regional/volume pricing, submit `ManualInvoice` / `SalesOrder`, track dealer/reseller commissions.
  - **Sales Leaderboard & Targets (`MOD-1.7`):** Personal & team quota attainment, conversion %, and commission tracking.
- **Scope & Restrictions:** `self` / `assigned team` / `territory` / `region`; discount overrides above threshold require Manager/Director approval; no ledger posting or payroll access.

### 2.2 Marketing Department
- **Roles:** `Marketing Director`, `Brand Manager`, `Growth / Performance Marketer`, `SEO Specialist`, `Content / Social Manager`, `Campaign Manager`, `Designer`, `Event Manager`, `Marketing Analyst`
- **Modules:**
  - **Campaigns & Attribution (`MOD-1.5`):** Manage Meta FB/IG Lead Ads, Google Ads, WhatsApp campaigns, UTM tracking, consent management, CAC & ROAS analytics.
  - **Lead Routing (`MOD-1.5`):** Territory/round-robin lead assignment rules to Sales.
- **Scope & Restrictions:** `department` / `brand` scope; cannot edit closed invoices, financial ledgers, or employee HR records.

### 2.3 Engineering / IT Department
- **Roles:** `Engineering Director`, `Software Architect`, `Engineering Manager`, `Tech Lead`, `Frontend / Backend / Full-stack / Mobile Developer`, `QA Lead`, `Manual / Automation QA`, `DevOps / SRE`, `Cloud Engineer`, `DBA`, `Data Engineer`, `UI/UX Designer`, `Scrum Master`, `Product Manager / Owner`, `Business Analyst`, `Release Manager`, `Technical Writer`
- **Modules:**
  - **IT SDLC & Agile Delivery (`MOD-4.3`):** `Portfolio → Project → Epic → Sprint → Task → Bug / TestCase`, Kanban/sprints, story points, QA plans, UAT, incidents & RCA.
  - **GitHub Code & Activity Sync (`MOD-4.3`):** Links `githubUsername` to `Employee`; tracks commits pushed, lines changed, PRs opened/merged, code reviews, CI/CD builds, and releases (feeds directly into the **Director/CEO Dashboard** & tech ranking).
- **Scope & Restrictions:** `assigned project` / `team` / `department`; developers have **no production deploy or finance access by default**; production releases require QA + Security/CTO approval gates.

### 2.4 Operations, Field Service & Support Department
- **Roles:** `Operations Director`, `Regional Operations Manager`, `Installation Manager`, `Field Supervisor`, `Technician`, `Dispatch Coordinator`, `Service Manager`, `Support Lead`, `L1 / L2 / L3 Support`, `NOC Operator`, `Fleet / Logistics Coordinator`, `Quality Inspector`
- **Modules:**
  - **Field Tasks & QR Checkpoints (`MOD-1.6`):** Execute assigned tasks with photo/audio/video proof, scan QR checkpoints with GPS & questionnaire logs.
  - **Installations & Work Orders (`MOD-2.5`):** `INHOUSE` / `3RD_PARTY` technician dispatch, geotagged installation proof, `macIds`, customer signoff, GPS/SaaS activation.
  - **Support Tickets & NOC (`MOD-2.5`, `MOD-4.1`):** Omnichannel ticket inbox, SLA timers, escalations, live GPS/IoT device diagnostics, geofence & overspeed alerts.
- **Scope & Restrictions:** Technicians & Field Staff see **only their assigned work orders, tasks, and allocated stock** (`self` / `assigned team`); no access to other territories' customer data or payroll.

### 2.5 Finance & Accounting Department
- **Roles:** `Finance Controller`, `Accounts Manager`, `Accountant`, `AP / AR Executive`, `Billing Executive`, `Tax / GST Specialist`, `Treasury`, `Collections Executive`, `Payroll Specialist`, `Financial Analyst`
- **Modules:**
  - **GST Billing & Collections (`MOD-2.4`):** Generate GST invoices (CGST/SGST/IGST, HSN/SAC), credit/debit notes, `ManualInvoice`, record Cash/UPI/Card/Bank payments, process Maker-Checker refunds.
  - **General Ledger & Close (`MOD-3.6`):** Chart of accounts, double-entry `Journal`, cost centers, bank reconciliation, AR/AP aging, P&L, Balance Sheet, Cash Flow, and period locks.
  - **Expense & Vendor Settlement (`MOD-3.4`, `MOD-3.5`):** 3-way match vendor bills, audit/approve employee & branch expenses, and release payment batches.
- **Scope & Restrictions:** `company` / `branch` finance scope; **Maker-Checker** strictly blocks approving own expenses, refunds, or vendor bank changes; Payroll Specialist salary access is policy-scoped.

### 2.6 HR & Admin Department
- **Roles:** `HR Director`, `HRBP`, `Recruiter`, `HR Operations`, `Attendance / Leave Admin`, `L&D`, `Performance Manager`, `Office Administrator`, `Facilities`, `Travel Desk`
- **Modules:**
  - **HRIS & Recruitment (`MOD-3.1`):** Manpower requisitions, ATS, offers, onboarding, background checks, employee master, documents & expiry alerts.
  - **Attendance & Leave (`MOD-3.2`):** Biometric/geofence/face-recognition attendance, shifts/rosters, holidays, leave accruals & approvals.
  - **Payroll & Performance (`MOD-3.3`):** `SalaryStructurePolicy` (PF/ESI/PT/TDS), `PayRun`, policy-masked `Payslip`s, OKRs & appraisals.
- **Scope & Restrictions:** `branch` / `department` / `company` HR scope; **sensitive salary/bank fields are masked** unless explicitly granted by Payroll/HR policy; payroll runs require Maker-Checker lock.

### 2.7 Supply Chain, Procurement & Inventory Department
- **Roles:** `Procurement Head`, `Buyer`, `Vendor Manager`, `Warehouse Manager`, `Storekeeper`, `Inventory Controller`, `Returns / RMA Specialist`, `Asset Manager`
- **Modules:**
  - **Procurement (`MOD-3.4`):** `PR → RFQ → Vendor Comparison → PO → GRN / QC → Vendor Billing`.
  - **Multi-Warehouse & Serialized Inventory (`MOD-2.3`):** Warehouse bins, stock batches, serial/IMEI tracking, `In`/`Out`/`Transfer` movements, reorder points, defective stock, RMA/replacements, and company asset allocation.
- **Scope & Restrictions:** `warehouse` / `branch` / `company` scope; cannot modify financial journals directly or approve own POs/vendor payments.

### 2.8 Legal, Security & Compliance Department
- **Roles:** `Legal Counsel`, `Contract Manager`, `Compliance Officer`, `Privacy Officer`, `Security Administrator`, `SOC Analyst`, `Risk Manager`
- **Modules:**
  - **Legal & Compliance (`MOD-4.4`):** Contract lifecycle, NDAs, tender/bid tracker, risk register, CAPA, compliance calendar, DSAR/privacy requests.
  - **Security & Audit (`MOD-1.3`, `MOD-1.4`):** `AuditEvent` monitoring, access reviews, MFA/IP/session policies, breach incident workflows.
- **Scope & Restrictions:** Scoped to legal/compliance/security records; read-only audit access does not grant operational payout or code-deploy rights.

### 2.9 Customer Success & E-Commerce Department
- **Roles:** `Customer Success Manager`, `Account Manager`, `Onboarding Specialist`, `Helpdesk Agent`, `Ecommerce Manager`, `Marketplace Operator`, `Order Processing Executive`, `Refund / Returns Executive`
- **Modules:**
  - **Marketplace & Ecommerce OMS (`MOD-2.2`):** Manage Amazon, Flipkart, Myntra, Shopify & website orders (`TO_ACCEPT → COMPLETED / CANCELLED_RETURN`), inventory reservation, shipping & marketplace reconciliation.
  - **Customer Onboarding & Renewals (`MOD-4.2`, `MOD-2.5`):** SaaS/GPS onboarding, license entitlements, renewals/AMC, helpdesk tickets, CSAT/NPS, and Maker-Checker refunds.
- **Scope & Restrictions:** `assigned accounts` / `channel` scope; refunds require Maker-Checker approval.

### 2.10 External Portal Users
- **Roles:** `Customer Admin / User`, `Dealer / Distributor`, `Franchisee`, `Supplier Portal User`, `Auditor (read-only)`, `Implementation Partner`, `Temporary Contractor`
- **Modules:** Scoped self-service portals only:
  - **Customers:** View own orders, invoices, support tickets, installations, and GPS/SaaS subscriptions.
  - **Dealers / Franchisees:** Place partner orders, track commissions, credit limits, and territory leads.
  - **Suppliers:** View assigned RFQs, POs, GRN status, and payment status.
  - **Auditors / Partners / Contractors:** Time-bound, read-only or task-specific access (`explicit records` scope only).

---

## 3. Downward Role Creation Rule (Enforced by `guardApiRoute`)
- Every Department Head / Manager can create & assign users **only within their own department/branch and strictly below their own hierarchy level**.
- No role can grant a permission (`Grant`) or scope (`group` / `company`) higher than what it already holds (`evaluatePolicy()` rejects privilege escalation and logs to `AuditEvent`).
