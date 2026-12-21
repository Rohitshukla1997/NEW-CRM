# NovaCRM — Marg ERP Implementation Roadmap

| Phase | Scope | Key Deliverables |
| :--- | :--- | :--- |
| **Phase 0** | Existing Code Audit | Complete audit of models, APIs, UI, RBAC, and `docs/marg/*` baseline (Done). |
| **Phase 1** | Core Accounting Architecture | `MargAccountGroup`, `MargAccount`, `MargJournal`, `MargJournalLine`, `MargFinancialYear`, `MargVoucherSequence`, `MargPostingEngine`, `MargAccountingService`, `MargNumberingService`, `MargFinancialYearService`. |
| **Phase 2** | Inventory Engine | `MargStockMovement`, `MargStockBatch`, `MargInventoryService` (FIFO/Weighted Avg, negative-stock policy, batch/expiry). |
| **Phase 3** | GST Engine | `MargGSTService` (place-of-supply, CGST/SGST/IGST/Cess, RCM, exempt/nil, GSTR-1/3B registers). |
| **Phase 4** | Sales & Purchase Upgrade | Draft/Approve/Post/Cancel lifecycle, full GST header/lines, PDF/print export, duplicate supplier invoice guard. |
| **Phase 5** | Receipts, Payments & Banking | `MargBillAllocation`, `MargBillAllocationService`, `MargVoucherService`, multi-bill settlement, advances, bank reconciliation. |
| **Phase 6** | Returns, Contra & Proforma | Return qty eligibility validation, Credit/Debit note journals, atomic Contra journals, atomic Proforma conversion. |
| **Phase 7** | Ledgers & Financial Reports | `MargReportService` (Day Book, Cash/Bank Book, Trial Balance, P&L, Balance Sheet, Cash Flow, Outstanding, Stock & GST reports, Excel/PDF export). |
| **Phase 8** | L0–L8 Permissions & Security | Granular permission keys, company-scope validation, Maker-Checker enforcement, audit trail hardening. |
| **Phase 9** | Migration & Production Readiness | Legacy data backfill script, balance reconciliation, automated test suite, performance & index verification. |
