# NovaCRM — GST & Tax Calculation Rules

1. **Centralized Calculation (`MargGSTService`)**: All line-item, invoice-level, return-level, and proforma tax math must be computed on the server by `MargGSTService` (never duplicated across UI components).
2. **Taxable Value & Discounts**:
   - Supports tax-exclusive and tax-inclusive unit pricing.
   - Line discount (`%` or flat) reduces taxable value before GST calculation.
   - Supports invoice-level discount, freight, and additional charges.
3. **CGST + SGST vs. IGST (Place of Supply)**:
   - Determined from **Place of Supply**, **Supplier/Company GST Registration State**, **Supply Type** (Regular, SEZ, Export, Exempt, Nil-Rated), and **RCM** flag — not solely by naive string comparison of customer state.
   - Intrastate regular supply: splits `gstPct` into `cgstPct = gstPct / 2` and `sgstPct = gstPct / 2`.
   - Interstate / SEZ / Import-export supply: applies `igstPct = gstPct`.
   - Exempt / Nil-rated supplies: `0%` tax, tracked separately for GSTR-1 / GSTR-3B.
4. **Credit Notes & Debit Notes**:
   - `SALES_RETURN` (Credit Note) reverses proportional taxable value and Output GST.
   - `PURCHASE_RETURN` (Debit Note) reverses proportional taxable value and Input GST.
5. **GST Compliance Integrity**:
   - Required registers: GSTR-1 working (B2B, B2C, HSN summary, CDNR), GSTR-3B working, Sales/Purchase GST registers, ITC & Output registers, RCM register, Exempt/Nil register.
   - **No Fake E-Invoice / E-Way Bill Data**: Never generate mock IRNs, QR codes, or fake NIC/GSP submission statuses.
