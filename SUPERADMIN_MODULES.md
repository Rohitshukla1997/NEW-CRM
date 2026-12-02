# Super Admin — Modules, Capabilities & Control Plane Doc

> **Role:** `SUPERADMIN` (Platform Root Administrator)  
> **Scope:** Cross-Tenant Platform Root (creates Tenants, Legal Entities, Top-Level Director/MD credentials, Global Policies, Master Data, Integrations & System Health)  
> **Reference:** [MASTER_PROJECT_BLUEPRINT.md](file:///d:/CRM%20NEW/MASTER_PROJECT_BLUEPRINT.md) | [MODULES_LIST.md](file:///d:/CRM%20NEW/MODULES_LIST.md)

---

## 1. Super Admin Core Modules List

| # | Module ID | Super Admin Module | Primary Responsibilities | Routes / APIs | Core Collections |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **MOD-1.2** | **Tenant & Legal Entity Builder** | Create/configure `Tenant`s (multi-company, multi-brand), `LegalEntity`s, `Division`s, `Brand`s, `Branch`es, `CostCenter`s, `Department`s, `Team`s, and custom hierarchy levels without code changes | `/superadmin/tenants`, `/org/structure`, `/api/v1/org/*` | `Tenant`, `LegalEntity`, `OrgUnit`, `Position`, `ReportingEdge` |
| **2** | **MOD-1.1** | **Director/MD Provisioning & Identity Control** | Create top-level **Director / Managing Director** credentials & root `Assignment`s (initiating the `Super Admin → Director/MD → CEO → Dept Heads → Staff` cascade), reset passwords, lock/unlock users, revoke sessions (`tokenVersion`), restricted `impersonate` | `/superadmin/users`, `/api/v1/users/*`, `/api/v1/auth/*` | `User`, `Assignment` |
| **3** | **MOD-1.3** | **Role Templates, Custom Roles & Policy Engine** | Manage the 12 department role templates, create unlimited custom `Role`s, configure RBAC/ABAC/ReBAC `Policy` + `PolicyCondition`s, per-user `Grant`/`Deny` overrides, `Delegation` rules, and `ApprovalDefinition` chains | `/org/policies`, `/api/v1/admin/policies/*` | `Role`, `Permission`, `ResourceType`, `Policy`, `PolicyCondition`, `Grant`, `Deny`, `Delegation`, `ApprovalDefinition` |
| **4** | **MOD-1.3** | **Permission Simulator** | Test and trace why any user can or cannot (`ALLOW` / `DENY`) perform any of the 18 actions across 11 scopes on any record, with policy version & audit trace | `/org/simulator`, `/api/v1/admin/policies/simulate` | `Policy`, `Grant`, `Deny`, `Delegation`, `AuditEvent` |
| **5** | **MOD-1.4** | **Immutable Audit & Security Console** | Inspect append-only `AuditEvent` logs (actor, action, `correlationId`, before/after redacted diffs, denied API attempts, exports, policy changes) and configure MFA/IP/session policies | `/org/audit`, `/api/v1/audit/*` | `AuditEvent` |
| **6** | **MOD-1.4** | **Master Data, Calendars & Form/Field Config** | Configure `CompanyCalendar`, `Holiday`s, `NumberSequence` prefixes (invoices, orders, leads), currencies, GST/tax presets, custom forms (`InventoryTypeConfig`, `StandardField`), and notification templates | `/org/settings`, `/api/v1/master/*` | `CompanyCalendar`, `Holiday`, `NumberSequence`, `InventoryTypeConfig`, `StandardField` |
| **7** | **MOD-2.2** | **Integration & Marketplace Hub** | Configure encrypted (`AES-256-CBC`) tenant/branch connectors: Amazon SP-API, Flipkart Seller, Shopify, Meta FB/IG Lead Ads, WhatsApp Business, Payment Gateways, Biometric & GPS/IoT adapters | `/integrations`, `/api/v1/marketplaces/*`, `/api/v1/integrations/*` | `MarketplaceIntegration`, `MetaPage` |
| **8** | **MOD-4.2** | **SaaS Plans, Subscriptions & Feature Entitlements** | Define `Package`s, seat/license limits, module entitlements per `Tenant`, billing cycles, and renewal tracking | `/superadmin/subscriptions`, `/api/v1/subscriptions/*` | `Package`, `Subscription`, `Renewal` |
| **9** | **MOD-4.5** | **No-Code Workflow & Automation Builder** | Create/version `WorkflowDefinition`s (triggers, conditions, approval stages, webhooks, retries) and monitor `WorkflowRun` / Dead-Letter Queue | `/automation`, `/api/v1/workflows/*` | `WorkflowDefinition`, `WorkflowRun` |
| **10** | **MOD-0.1** | **Platform Health & DB Diagnostics** | Monitor `emp_core` (ACID) and `emp_telemetry` (Time-Series) database connectivity, queue latency, and tenant isolation health checks | `/superadmin/health`, `/api/v1/health` | System diagnostics |

---

## 2. Super Admin Top-Down Onboarding Flow (Step-by-Step)

1. **Create Tenant & Legal Entity (`MOD-1.2`):** Super Admin creates the company (`Tenant` + `LegalEntity`) and enables its licensed modules (`MOD-4.2`).
2. **Provision Director / Managing Director (`MOD-1.1`):** Super Admin creates the root **Director / MD** `User` + `Position` + `Assignment`.
3. **Handoff to Organization Cascade (`MOD-1.1` + `MOD-1.3`):**
   - **Director / MD** logs in and creates the **CEO** (and optional Governance/Board roles).
   - **CEO** creates **C-Suite** (`COO`, `CTO`, `CFO`, `CSO`, `CMO`, `CHRO`, etc.) and **Department Heads** across the 12 departments.
   - **Department Heads / Managers** create subordinate roles & credentials **only downward** within their own department and reporting tree.
4. **Governance & Guardrails (`MOD-1.3` + `MOD-1.4`):** Every Super Admin and downstream action is checked by `guardApiRoute()` + `evaluatePolicy()` and recorded in `AuditEvent`.

---

## 3. Suggested Super Admin Sidebar Section (`/superadmin/*`)
When logged in as `SUPERADMIN`, the dark-navy `#1e2330` sidebar exposes:
- **Tenants & Org Structure** (`/org/structure`)
- **Users & Director Provisioning** (`/superadmin/users`)
- **Roles & Policy Engine** (`/org/policies`)
- **Permission Simulator** (`/org/simulator`)
- **Audit Logs** (`/org/audit`)
- **Master Data & Settings** (`/org/settings`)
- **Integrations Hub** (`/integrations`)
- **Subscriptions & Plans** (`/superadmin/subscriptions`)
- **Workflow Builder** (`/automation`)
- **System Health** (`/superadmin/health`)
