# NovaCRM — L0–L8 Permission Matrix (Accounts & Deals)

Preserves `HierarchyTier` (`L0`–`L8`) from `types/auth.types.ts` and `models/Role.ts`.

| Tier | Level | Sidebar (`deals`) | Company Scope | Draft/Create | Approve/Post (Maker-Checker) | Period Close / Reopen |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `SUPERADMIN` | L0 | Always Visible | All tenant companies | Allowed | Allowed (non-self) | Allowed |
| `DIRECTOR` | L1 | `allowedModules` | Assigned/Org companies | Allowed | Allowed (non-self) | Allowed |
| `CEO` | L2 | `allowedModules` | Assigned/Org companies | Allowed | Allowed (non-self) | Allowed |
| `CSUITE` | L3 | `allowedModules` | Assigned division/company | Allowed | Allowed (non-self) | CFO / Finance only |
| `DEPARTMENT_HEAD` | L4 | `allowedModules` | Assigned department/company | Allowed | Allowed (non-self) | Denied |
| `MANAGER` | L5 | `allowedModules` | Assigned team/company | Allowed | Limited (`approve`) | Denied |
| `TEAM_LEAD` | L6 | `allowedModules` | Assigned team/company | Draft/Create | Denied | Denied |
| `STAFF` | L7 | `allowedModules` | Self/Assigned company | Draft/Create | Denied | Denied |
| `EXTERNAL` | L8 | `allowedModules` | Explicit read-only | Denied | Denied | Denied |

## Granular Permission Keys (Phase 8 Target)
- `sales.invoice.{view,create,edit_draft,approve,post,cancel}`
- `purchase.invoice.{view,create,approve,post}`
- `accounts.voucher.{view,create,approve,post,reverse}`
- `accounts.master.manage`, `accounts.period.{close,reopen}`
- `gst.report.view`, `gst.return.{prepare,approve,submit}`
- `inventory.{adjust,transfer}`, `bank.reconcile`
