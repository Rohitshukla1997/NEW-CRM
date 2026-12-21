# NovaCRM — Marg ERP Target Architecture

## 1. Layered Service Architecture
All financial, tax, and inventory mutations must flow through a centralized service layer under `lib/marg/`:

```text
API Route (Next.js App Router)
  ├── 1. Zod Request Validation
  ├── 2. guardApiRoute + Company Scope + Granular Permission Check
  └── 3. MargPostingEngine (MongoDB ClientSession Transaction)
           ├── MargFinancialYearService (verify open/unlocked FY)
           ├── MargNumberingService (atomic voucher sequence)
           ├── MargGSTService (place-of-supply, CGST/SGST/IGST, Cess)
           ├── MargInventoryService (MargStockMovement + MargStockBatch + valuation)
           ├── MargAccountingService (balanced MargJournal + MargJournalLine)
           ├── MargBillAllocationService (bill-wise settlement & advances)
           └── AuditEvent (immutable audit log)
```

## 2. Service Responsibilities
- **`MargPostingEngine`**: Orchestrates atomic MongoDB session (`startSession` / `withTransaction`), idempotency key checks, and calls domain services in sequence.
- **`MargAccountingService`**: Validates `totalDebit === totalCredit`, creates `MargJournal` + `MargJournalLine`, and handles `reverseJournal()` for cancellations/reversals.
- **`MargGSTService`**: Computes line-level taxable value, CGST/SGST vs. IGST based on place-of-supply & registration, RCM, exempt/nil-rated supplies, and rounding.
- **`MargInventoryService`**: Records permanent `MargStockMovement` entries, manages `MargStockBatch` (batch/expiry/MRP), enforces negative-stock policy, and computes FIFO / weighted average valuation.
- **`MargVoucherService`**: Coordinates Receipt, Payment, Contra, and Journal vouchers with `MargCashBank` reconciliation.
- **`MargBillAllocationService`**: Manages `MargBillAllocation` for full, partial, multi-bill, and unallocated advance settlements.
- **`MargReportService`**: Generates Trial Balance, P&L, Balance Sheet, Cash Flow, Day Book, Cash/Bank Book, Registers, Stock Summary/Ledger, and GSTR-1/3B workings strictly from **posted** journals and stock movements.
- **`MargFinancialYearService`**: Manages `MargFinancialYear` (creation, activation, locking, closing, opening balance carry-forward).
- **`MargNumberingService`**: Atomic `findOneAndUpdate` on `MargVoucherSequence` keyed by `(tenantId, companyId, financialYearId, voucherType)`.
- **`MargReconciliationService`**: Bank reconciliation and legacy-to-journal balance verification.
