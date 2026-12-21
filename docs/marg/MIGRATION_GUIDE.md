# NovaCRM — Marg ERP Migration Guide

## Principles
1. **Zero Data Loss**: Never drop or overwrite existing `MargCompany`, `MargItem`, `MargLedger`, `MargCashBank`, `MargBill`, `MargVoucher`, `MargReturn`, `MargContra`, or `MargProforma` documents.
2. **Legacy Compatibility**: Existing bills/vouchers without `status` or `financialYearId` are treated as legacy `POSTED` records during migration backfill.

## Planned Migration Steps (Phase 9)
1. **Financial Year & System Accounts**: For each `MargCompany`, create default `MargFinancialYear` (matching `company.financialYear`), `MargAccountGroup` tree, and system `MargAccount` records (`Sales`, `Purchase`, `Output CGST/SGST/IGST`, `Input CGST/SGST/IGST`, `Round Off`).
2. **Ledger & CashBank Account Linking**: Create/link `MargAccount` for every existing `MargLedger` and `MargCashBank`.
3. **Opening Stock Movements**: Seed `OPENING` `MargStockMovement` records matching `MargItem.currentStock` so permanent stock ledger balances match current inventory.
4. **Historical Bill & Voucher Backfill**: Backfill `status: "POSTED"`, `MargBillAllocation` for existing linked vouchers, and `MargJournal` / `MargJournalLine` entries with reconciliation verification against `MargReconciliationService`.
5. **Dry-Run & Rollback**: Run migration in `--dry-run` mode first and verify Trial Balance & Cash/Bank balances match pre-migration totals.
