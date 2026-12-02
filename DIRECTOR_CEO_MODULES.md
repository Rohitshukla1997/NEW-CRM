# Director / Managing Director & CEO — Modules & Capabilities Doc

> **Roles Covered:** `Director / Managing Director`, `CEO`, `Chairperson / Board Member`, `Executive Assistant`, `Internal Auditor`  
> **Position in Cascade:** Provisioned by **Super Admin** (`SUPERADMIN_MODULES.md`) → **Director / MD** provisions **CEO** → **CEO** provisions **C-Suite & Department Heads** across all 12 departments.  
> **Reference:** [MASTER_PROJECT_BLUEPRINT.md](file:///d:/CRM%20NEW/MASTER_PROJECT_BLUEPRINT.md) | [MODULES_LIST.md](file:///d:/CRM%20NEW/MODULES_LIST.md)

---

## 1. Director / MD & CEO Modules List

| # | Module ID | Module Name | Primary Responsibilities & Scope | Routes / APIs | Core Collections |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **MOD-1.1** | **Executive & C-Suite Provisioning** | **Director / MD** creates & provisions **CEO**; **CEO** creates & provisions **C-Suite** (`COO`, `CTO`, `CFO`, `CSO`, `CMO`, `CHRO`, `CIO`, `CPO`, `CISO`, `CLO`, `CCO`, `CXO`, `Chief Procurement Officer`) and **Department Heads** across all 12 departments | `/org/users`, `/api/v1/users/*` | `User`, `Assignment`, `Position` |
| **2** | **MOD-1.2** | **Company / Group Org Structure** | Configure `LegalEntity`, `Division`, `Brand`, `Branch`, `Department`, `Team`, `Position`, and `ReportingEdge` (`PRIMARY`, `DOTTED`, `PROJECT`) within assigned `Tenant` / `LegalEntity` scope (cycle-checked) | `/org/structure`, `/api/v1/org/*` | `LegalEntity`, `OrgUnit`, `Position`, `ReportingEdge`, `Assignment` |
| **3** | **MOD-1.7** | **Unified Director / CEO Executive Dashboard & PDF Export** | All-in-one executive command center: **Staff Ranking & Leaderboard** (work/task completion, SLA %, sales & revenue, **GitHub code pushes & PRs** per employee), **Sales, Revenue, Profit & Loss (P&L) & Expenses** (Booked Sales, Invoiced Revenue, Cash Collected, COGS, Employee/Branch Expenses, Gross Margin, Net P&L, Net Cash), **Full Analytics & Lead Conversion Funnel** (source attribution, stage conversion %, velocity), **Engineering & GitHub Delivery**, **Branch/Department Performance Matrix**, and one-click monochrome PDF export | `/dashboard`, `/api/v1/dashboards/executive`, `/api/v1/dashboards/executive/export` | `SalesOrder`, `MarketplaceOrder`, `Invoice`, `Payment`, `Expense`, `BranchExpense`, `Journal`, `Lead`, `Task`, `Employee`, `GitHubActivity`, `Project` |
| **4** | **MOD-1.3** | **Strategic Approvals & Temporary Delegations** | Approve/reject high-value quotes, capex, budgets, and strategic requests; grant effective-dated temporary acting authority (`Delegation`) with automatic expiry | `/approvals`, `/org/delegations`, `/api/v1/approvals/*` | `ApprovalInstance`, `Delegation`, `AuditEvent` |
| **5** | **MOD-4.4** | **Board Governance, Risk & Compliance Scorecard** | Review company scorecard, risk register, compliance calendar, board action tracker, and audit summaries (Internal Auditor has read-only time-bound evidence access) | `/governance/scorecard`, `/legal/risk`, `/api/v1/governance/*` | `RiskRegister`, `ComplianceTask`, `AuditEvent` |
| **6** | **MOD-3.6** | **Consolidated Group Financial Summary & Cash Runway** | View reconciled P&L, cash runway, AR/AP aging & top debtors, budget vs. actual variance, margin by product/brand/branch, and anomaly/fraud flags (read-only executive view; ledger posting belongs to Finance) | `/finance/summary`, `/api/v1/finance/summary` | `Journal`, `LedgerAccount`, `Invoice`, `Payment` (aggregated) |
| **7** | **MOD-4.2 / 2.5** | **Customer Health, Churn, Renewals & SLA Escalations** | Track SaaS/GPS/AMC renewal pipeline (7/30/60-day expiries), churn & NRR, P1 support ticket escalations, CSAT/NPS, and field installation backlog | `/executive/customer-health`, `/api/v1/dashboards/customer-health` | `Subscription`, `Renewal`, `SupportTicket`, `Installation` |
| **8** | **MOD-2.2 / 2.3** | **Omnichannel Revenue (Social, Shopping Platforms & Manual Sales) & Inventory** | Unified revenue breakdown across **Social Platforms** (Meta FB/IG, WhatsApp, Google Ads, Web), **Shopping Platforms** (Amazon, Flipkart, Myntra, Shopify, POS), and **Manual Sales** (direct B2B, `ManualInvoice`, branch/dealer sales) + **Total Combined Revenue**, marketplace fees/returns, low-stock alerts & RMA rates | `/executive/channels`, `/api/v1/dashboards/channels` | `MarketplaceOrder`, `SalesOrder`, `ManualInvoice`, `Lead`, `InventoryItem`, `SalesReturn` |
| **9** | **MOD-3.1 / 3.2** | **Workforce Pulse, Attendance & Hiring Overview** | View aggregated headcount by department/branch, daily attendance % (present/leave/late), open hiring requisitions, and attrition (individual salary/PII stays masked) | `/executive/workforce`, `/api/v1/dashboards/workforce` | `Employee`, `Attendance`, `LeaveRequest`, `ManpowerRequisition` |
| **10** | **MOD-4.5** | **Department OKRs & Scheduled Executive Digest** | Track Target vs. Actual OKRs per department/branch and schedule automated daily/weekly PDF/email executive digests (P&L, cash, top staff, SLAs, GitHub releases) | `/executive/okrs`, `/api/v1/dashboards/digest` | `WorkflowDefinition`, `CustomReport` |

---

## 2. Role-by-Role Scope & High-Risk Restrictions

| Role | Allowed Scope | High-Risk Restrictions |
| :--- | :--- | :--- |
| **Director / Managing Director** | Provisions **CEO** & Governance roles; views group/company KPIs and approves strategic/board actions | Cannot bypass Maker-Checker on own expenses/payments; payroll details only by explicit policy |
| **CEO** | Provisions **C-Suite & Department Heads**; views aggregated group KPIs, sales funnel, delivery health, churn, risk & company scorecard | Payroll/salary details **masked by default** unless explicitly policy-granted; cannot self-approve own requests |
| **Board Member / Chairperson** | Aggregated group KPIs, board action tracker, risk & audit summaries | Read-only governance scope; no operational edits or payouts |
| **Executive Assistant** | Calendar, reminders, board packs, delegated scheduling/coordination | Restricted to explicitly delegated tasks; no financial approvals or PII exports |
| **Internal Auditor** | Time-bound read-only access to `AuditEvent`, financial reconciliations, and compliance evidence | Zero write/modify/approve permissions (`DENY` on all mutations) |

---

## 3. Unified Director / CEO Dashboard (`/dashboard`) — All-in-One Sections

The Director / MD and CEO see a single consolidated executive dashboard with drilldown from **Group → Legal Entity → Branch → Department → Individual Staff**:

1. **Staff Ranking & Performance Leaderboard:**
   - Ranks every employee across departments by **Work & Task Completion** (tasks completed, on-time SLA %, QR checkpoints, installations), **Sales & Revenue Closed**, **Lead Conversion Rate**, **Engineering GitHub Output** (commits pushed, PRs merged, story points/tasks closed), and overall **Productivity Score**.
   - Filterable by `Department`, `Branch/OrgUnit`, `Role`, and `Date Range` (`DateRangeFilter` / `InfiniteFilterBox`).
2. **Engineering & Tech Staff GitHub Delivery Tracking (`MOD-4.3` + GitHub Integration):**
   - Connects repositories via **GitHub App / OAuth & signed Webhooks** (`push`, `pull_request`, `workflow_run`, `release`), mapping `githubUsername` to each `Employee`.
   - Displays per-developer and per-team work details on `/dashboard`: **Commits Pushed**, **Lines Added / Deleted**, **PRs Opened & Merged**, **Code Reviews Completed**, **Linked Sprint Tasks/Bugs Closed**, **CI/CD Build Pass Rate**, and **Release Frequency** — with drilldown to exact repos, branches, and PRs.
3. **Total Revenue, Social + Shopping + Manual Sales, Profit & Loss (P&L) & Expenses:**
   - **Total Revenue Rollup (All Channels Combined):**
     - **Social Platform Sales & Revenue:** Revenue attributed from **Facebook/Instagram (Meta Lead Ads)**, **WhatsApp-assisted sales**, **Google Ads**, **Website/Landing Pages**, and **Referrals** (with order count, conversion %, and ROAS).
     - **Shopping / Marketplace Platform Sales & Revenue:** **Amazon**, **Flipkart**, **Myntra**, **Shopify / Own Ecommerce**, and **POS** (showing GMV, marketplace fees, returns/cancellations, and net realized revenue).
     - **Manual & Direct Sales Revenue:** Offline/direct B2B orders, **Manual Sales (`ManualInvoice` / `SalesOrder`)**, **Dealer/Distributor** sales, and **Field/Branch** direct collections.
     - **Combined Grand Total:** `Total Revenue = Social Platform Revenue + Shopping Platform Revenue + Manual/Direct Sales Revenue + SaaS/AMC Renewals`, broken down into **Booked Sales**, **Invoiced/Recognized Revenue**, and **Cash Collected**.
   - **Expenses & Cost Breakdown:** Employee Expenses, Branch Expenses, COGS, Marketplace Fees, and Aggregated Payroll Cost (individual salary fields remain masked unless explicitly policy-granted).
   - **Profit & Loss (P&L) Summary:** Gross Profit, Gross Margin %, Operating Expenses, Net Profit / Loss, and Net Cash Position.
4. **Full Analytics & Lead Conversion Funnel:**
   - End-to-end funnel (`Captured → Qualified → Opportunity → Demo → Quotation → Negotiation → Won / Lost`) with stage-by-stage conversion %, drop-off reasons, avg. deal cycle time, and source/campaign ROI (Meta FB/IG, WhatsApp, Web, Partner, Outbound).
5. **Branch & Department Performance Matrix + PDF Export:**
   - Paginated, sortable matrix comparing every Branch & Department on Revenue, Expenses, Net P&L, Tasks Completed, Lead Conversion %, Engineering Output, and Top-Ranked Staff, with one-click monochrome PDF export (`correlationId` audit watermark).
6. **Cash Runway, AR/AP Aging & Risk/Anomaly Alerts:**
   - Highlights overdue receivables (`30/60/90+` days) & top debtors, cash burn/runway months, budget vs. actual variance, and automated anomaly flags (unusual refund spikes, discount overrides, denied API spikes, overdue approvals).
7. **Customer Renewals, Churn, Support SLAs & Workforce Pulse:**
   - **Renewals & Retention:** Upcoming 7/30/60-day SaaS/GPS/AMC renewals, churn %, and P1 ticket/installation SLA breaches.
   - **Workforce Pulse (Aggregated):** Today's attendance %, leave count, open hiring requisitions, and department OKR attainment (`Target vs. Actual`) without exposing individual payroll/salary fields.
   - **Scheduled Morning Digest:** Optional automated daily/weekly PDF summary delivered to Director/CEO.

---

## 4. Executive Provisioning Cascade
1. **Director / MD** logs in with credentials created by **Super Admin**.
2. **Director / MD** creates the **CEO** account, `Position`, and `Assignment`.
3. **CEO** logs in and creates **C-Suite** (`COO`, `CTO`, `CFO`, `CSO`, `CMO`, `CHRO`, etc.) and **Department Heads**, delegating downward role-creation authority per department.
4. Every creation, delegation, export, and approval is enforced by `guardApiRoute()` + `evaluatePolicy()` and logged in `AuditEvent`.
