# External Portal Users & Partners — Modules & Capabilities Doc

> **Roles Covered:** `Customer Admin / User`, `Dealer / Distributor`, `Franchisee`, `Supplier Portal User`, `Auditor (read-only)`, `Implementation Partner`, `Temporary Contractor`  
> **Position in Cascade:** Provisioned by authorized **Tenant Admins / Channel Managers / Procurement / Legal / HR** with strict `explicit records` or `self` scope (`evaluatePolicy()`).  
> **Reference:** [MASTER_PROJECT_BLUEPRINT.md](file:///d:/CRM%20NEW/MASTER_PROJECT_BLUEPRINT.md) | [MODULES_LIST.md](file:///d:/CRM%20NEW/MODULES_LIST.md)

---

## 1. External Portal Modules & Role Matrix

| # | Role | Portal Modules & Capabilities | Allowed Scope | High-Risk Restrictions |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Customer Admin / User** | View own orders (`MOD-2.2`), GST invoices & payment receipts (`MOD-2.4`), raise/track support tickets (`MOD-2.5`), view installation signoffs, and manage own SaaS/GPS subscriptions & renewals (`MOD-4.2`) | `self` / `explicit records` (own `Account`) | Zero access to internal CRM, other customers, margins, or staff data |
| **2** | **Dealer / Distributor** | Partner portal (`MOD-2.1`, `MOD-2.2`): place B2B/dealer orders, view assigned territory leads (`MOD-1.5`), track credit limits, targets, schemes, rebates, and reseller commissions | `explicit records` (own `Dealer` / territory) | Cannot approve own credit limit, discounts above scheme, or view internal P&L |
| **3** | **Franchisee** | View franchise-scoped branch sales, local inventory (`MOD-2.3`), local customer orders/invoices (`MOD-2.4`), and franchise settlement statements | `explicit records` (assigned `Branch` / `Brand`) | Cannot access corporate ledger, other franchisees, or corporate payroll |
| **4** | **Supplier Portal User** | Procurement portal (`MOD-3.4`): respond to RFQs, view issued Purchase Orders (`PO`), upload dispatch/ASN & invoices, and track GRN/QC & payment status | `explicit records` (own `Vendor` POs/bills) | Zero access to internal pricing, other vendors' bids, or approval workflows |
| **5** | **Auditor (Read-Only)** | Time-bound read-only evidence view (`MOD-1.3`, `MOD-1.4`, `MOD-3.6`): inspect `AuditEvent` logs, reconciled financial statements, and compliance evidence | Time-bound `read` / `export` (if granted) | **Zero** create, update, delete, or approve permissions (`DENY` on all mutations) |
| **6** | **Implementation Partner** | View & update assigned `WorkOrder`s, `Installation`s (`MOD-2.5`), or `Project` tasks (`MOD-4.3`), upload geotagged completion proof | `explicit records` (assigned projects/work orders) | Cannot access unassigned customers, billing, or internal HR |
| **7** | **Temporary Contractor** | Time-bound access (`validFrom` → `validTo` auto-expiry) to assigned tasks (`MOD-1.6`) or engineering sprints (`MOD-4.3`) | `self` / `assigned team` (auto-expiring) | No production deploy, no PII export, and no financial/payroll access |

---

## 2. Security & Tenant Isolation Rules for External Users
1. **Strict Row-Level Isolation:** Every query is filtered by `tenantId` + `externalEntityId` (`customerId`, `dealerId`, `vendorId`) inside `guardApiRoute()`.
2. **Auto-Expiring Access:** `Auditor`, `Implementation Partner`, and `Temporary Contractor` accounts use effective-dated `Assignment`s (`validFrom` / `validTo`) that automatically revoke access on expiry.
3. **Full Audit Trail:** Every external login, download, RFQ bid, and ticket submission is logged in `AuditEvent` with IP and `correlationId`.

---

## 3. External Portal Routes, API Access & Onboarding Gate
- **Portal Routes:**
  - `/portal/customer` — Orders, GST Invoices, Support Tickets, Subscriptions/Renewals & Customer GPS/Device Status
  - `/portal/dealer` — Dealer Orders, Territory Leads, Credit Limits, Schemes & Commissions
  - `/portal/supplier` — RFQs, Purchase Orders, ASN/Invoice Upload & GRN/Payment Status
  - `/portal/auditor` — Time-bound Read-Only Audit & Financial Evidence
  - `/portal/partner` — Assigned Work Orders, Installations & Project Tasks
- **NDA / Terms Gate (`MOD-4.4`):** First-time external users must accept NDA/Portal Terms (logged with IP & timestamp in `AuditEvent`) before accessing records.
- **Scoped Read-Only API Keys (Optional):** Enterprise customers/partners (e.g., AIS-140 / fleet clients) may receive rate-limited, scoped API keys (`read` only for their own `Account`/`Device`s).
