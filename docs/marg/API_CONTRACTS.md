# NovaCRM — Marg ERP API Contracts

All endpoints live under `/api/v1/marg/*`, enforce `guardApiRoute` + `tenantId` + company-scope validation, and return JSON `{ data }` or `{ error, reason?, correlationId? }`.

| Endpoint | Methods | Purpose |
| :--- | :--- | :--- |
| `/api/v1/marg/companies` | `GET, POST, PATCH, DELETE` | Company master CRUD |
| `/api/v1/marg/companies/[id]/dashboard` | `GET` | Company-scoped KPIs (posted records only in Phase 1+) |
| `/api/v1/marg/bills` | `GET, POST, PATCH, DELETE` | Sales & Purchase bills (`?billType=SALES|PURCHASE&companyId=...`), lifecycle actions (`DRAFT`, `APPROVE`, `POST`, `CANCEL`) |
| `/api/v1/marg/items` | `GET, POST, PATCH, DELETE` | Item Master CRUD (`?companyId=...`) |
| `/api/v1/marg/ledgers` | `GET, POST, PATCH, DELETE` | Party & Account Ledger CRUD + `?ledgerId=` statement |
| `/api/v1/marg/cash-bank` | `GET, POST, PATCH, DELETE` | Cash & Bank accounts (`?companyId=...`) |
| `/api/v1/marg/vouchers` | `GET, POST, PATCH, DELETE` | Receipt & Payment vouchers (`?voucherType=RECEIPT|PAYMENT&companyId=...`) + bill allocations |
| `/api/v1/marg/returns` | `GET, POST, PATCH, DELETE` | Sales Return (Credit Note) & Purchase Return (Debit Note) |
| `/api/v1/marg/contra` | `GET, POST, PATCH, DELETE` | Cash ↔ Bank internal transfers |
| `/api/v1/marg/proforma` | `GET, POST, PATCH, DELETE` | Proforma / Quotation CRUD + `PATCH { action: "CONVERT", targetType }` |
| `/api/v1/marg/reports` *(Planned Phase 7)* | `GET` | Day Book, Trial Balance, P&L, Balance Sheet, Registers, GSTR-1/3B |
| `/api/v1/marg/financial-years` *(Planned Phase 1)* | `GET, POST, PATCH` | Financial year creation, activation, lock/close/reopen |
