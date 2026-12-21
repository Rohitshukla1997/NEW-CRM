# NovaCRM — Double-Entry Accounting Rules

1. **Balanced Journals**: Every `MargJournal` must satisfy `sum(lines.debit) === sum(lines.credit)` (validated to 2 decimal places / integer paise before commit).
2. **Immutability of Posted Records**: Once `status === "POSTED"`, bills, vouchers, returns, contra, and journals cannot be silently edited or deleted. Corrections require a **Reversal** (`REVERSED` status + offsetting `MargJournal`) or Credit/Debit Note.
3. **Draft Isolation**: `DRAFT` and `CANCELLED` documents must never affect `Trial Balance`, `P&L`, `Balance Sheet`, `Day Book`, `Party Ledger`, or official dashboard KPIs.
4. **Atomic Posting & Idempotency**: All writes for a posting execute inside a single MongoDB `ClientSession` transaction with an `idempotencyKey` unique index.
5. **Financial Year Locking**: Posting into a locked or closed `MargFinancialYear` is rejected unless explicitly reopened by an authorized role (`accounts.period.reopen`).
6. **Chart of Accounts Protection**: System accounts (`Sales`, `Purchase`, `Output CGST/SGST/IGST`, `Input CGST/SGST/IGST`, `Round Off`) and any ledger/account referenced by posted journals cannot be deleted.

## Standard Posting Templates
- **Sales Invoice (`POSTED`)**:
  - Dr `Customer (Sundry Debtor)` = Grand Total
  - Cr `Sales Account` = Taxable Value (+ Freight/Other Charges if applicable)
  - Cr `Output CGST` / `Output SGST` / `Output IGST` / `Output Cess` = Tax Amounts
- **Purchase Invoice (`POSTED`)**:
  - Dr `Purchase Account` = Taxable Value
  - Dr `Input CGST` / `Input SGST` / `Input IGST` = Eligible ITC (or RCM payable/input pair)
  - Cr `Supplier (Sundry Creditor)` = Grand Total
- **Receipt (`POSTED`)**:
  - Dr `Cash / Bank Account` = Amount
  - Cr `Customer (Sundry Debtor)` = Amount (linked via `MargBillAllocation`)
- **Payment (`POSTED`)**:
  - Dr `Supplier (Sundry Creditor)` = Amount (linked via `MargBillAllocation`)
  - Cr `Cash / Bank Account` = Amount
- **Contra (`POSTED`)**:
  - Dr `Destination Cash/Bank Account` = Amount
  - Cr `Source Cash/Bank Account` = Amount
