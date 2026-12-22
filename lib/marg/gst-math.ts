const round2 = (n: number): number => Math.round(n * 100 + 1e-9 * Math.sign(n)) / 100;

export type GstSupplyType = "REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED";
export type GstTreatment = "INTRASTATE" | "INTERSTATE" | "ZERO_OR_EXEMPT";

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function validateGstin(gstin: string): { valid: boolean; stateCode: string; normalized: string } {
  const normalized = (gstin || "").trim().toUpperCase();
  if (!normalized) return { valid: false, stateCode: "", normalized: "" };
  const valid = GSTIN_REGEX.test(normalized);
  return {
    valid,
    stateCode: valid ? normalized.slice(0, 2) : "",
    normalized,
  };
}

export function extractStateCode(gstinOrStateCode?: string): string {
  const val = (gstinOrStateCode || "").trim().toUpperCase();
  if (/^\d{2}/.test(val)) return val.slice(0, 2);
  return "";
}

export function resolveTaxTreatment(params: {
  supplierGstin?: string;
  supplierState?: string;
  placeOfSupply?: string;
  partyGstin?: string;
  supplyType?: GstSupplyType;
}): GstTreatment {
  const supplyType = params.supplyType || "REGULAR";
  if (supplyType === "EXEMPT" || supplyType === "NIL_RATED") {
    return "ZERO_OR_EXEMPT";
  }
  if (supplyType === "SEZ" || supplyType === "EXPORT") {
    return "INTERSTATE";
  }

  const supplierCode = extractStateCode(params.supplierGstin) || (params.supplierState || "").trim().toUpperCase();
  const posCode =
    extractStateCode(params.placeOfSupply) ||
    extractStateCode(params.partyGstin) ||
    (params.placeOfSupply || "").trim().toUpperCase();

  if (!supplierCode || !posCode) {
    // Fallback to intrastate when neither state code nor place-of-supply is configured
    return "INTRASTATE";
  }

  return supplierCode === posCode ? "INTRASTATE" : "INTERSTATE";
}

export interface GstLineInput {
  itemId?: string | null;
  itemName: string;
  code?: string;
  hsnCode?: string;
  qty: number;
  rate: number;
  discountPct?: number;
  discountAmount?: number;
  gstPct?: number;
  cessPct?: number;
  isTaxInclusive?: boolean;
}

export interface GstCalculatedLine {
  itemId?: string | null;
  itemName: string;
  code: string;
  hsnCode: string;
  qty: number;
  rate: number;
  discountPct: number;
  discountAmount: number;
  taxableAmount: number;
  gstPct: number;
  cgstPct: number;
  sgstPct: number;
  igstPct: number;
  cessPct: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  lineTotal: number;
}

export interface GstInvoiceCalculation {
  treatment: GstTreatment;
  supplyType: GstSupplyType;
  isRcm: boolean;
  lines: GstCalculatedLine[];
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  freight: number;
  otherCharges: number;
  /** Signed CR/DR note adjustment: + debit note (adds), − credit note (reduces). */
  crDrNote: number;
  roundOff: number;
  grandTotal: number;
}

export function calculateGstInvoice(params: {
  lines: GstLineInput[];
  supplierGstin?: string;
  supplierState?: string;
  placeOfSupply?: string;
  partyGstin?: string;
  supplyType?: GstSupplyType;
  isRcm?: boolean;
  invoiceDiscount?: number;
  freight?: number;
  otherCharges?: number;
  crDrNote?: number;
  /** Manual round off. When omitted, the total is rounded to the rupee (unless roundToRupee is false). */
  roundOff?: number | null;
  roundToRupee?: boolean;
}): GstInvoiceCalculation {
  const supplyType: GstSupplyType = params.supplyType || "REGULAR";
  const treatment = resolveTaxTreatment({
    supplierGstin: params.supplierGstin,
    supplierState: params.supplierState,
    placeOfSupply: params.placeOfSupply,
    partyGstin: params.partyGstin,
    supplyType,
  });

  let subtotal = 0;
  let lineDiscountTotal = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let cessTotal = 0;

  const calculatedLines: GstCalculatedLine[] = params.lines.map((l) => {
    const qty = Number(l.qty || 0);
    const rate = Number(l.rate || 0);
    const gstPct = treatment === "ZERO_OR_EXEMPT" ? 0 : Number(l.gstPct ?? 18);
    const cessPct = treatment === "ZERO_OR_EXEMPT" ? 0 : Number(l.cessPct ?? 0);
    const discPct = Number(l.discountPct ?? 0);

    let unitBase = rate;
    if (l.isTaxInclusive && gstPct + cessPct > 0) {
      unitBase = rate / (1 + (gstPct + cessPct) / 100);
    }

    const gross = round2(qty * unitBase);
    const discAmt =
      l.discountAmount !== undefined ? round2(Number(l.discountAmount)) : round2((gross * discPct) / 100);
    const taxable = round2(Math.max(0, gross - discAmt));

    const cgstPct = treatment === "INTRASTATE" ? round2(gstPct / 2) : 0;
    const sgstPct = treatment === "INTRASTATE" ? round2(gstPct / 2) : 0;
    const igstPct = treatment === "INTERSTATE" ? gstPct : 0;

    const cgstAmount = round2((taxable * cgstPct) / 100);
    const sgstAmount = round2((taxable * sgstPct) / 100);
    const igstAmount = round2((taxable * igstPct) / 100);
    const cessAmount = round2((taxable * cessPct) / 100);
    const lineTotal = round2(taxable + cgstAmount + sgstAmount + igstAmount + cessAmount);

    subtotal = round2(subtotal + gross);
    lineDiscountTotal = round2(lineDiscountTotal + discAmt);
    taxableTotal = round2(taxableTotal + taxable);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);
    cessTotal = round2(cessTotal + cessAmount);

    return {
      itemId: l.itemId || null,
      itemName: l.itemName,
      code: l.code || "",
      hsnCode: l.hsnCode || "",
      qty,
      rate: round2(rate),
      discountPct: discPct,
      discountAmount: discAmt,
      taxableAmount: taxable,
      gstPct,
      cgstPct,
      sgstPct,
      igstPct,
      cessPct,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      lineTotal,
    };
  });

  const invoiceDiscount = round2(Number(params.invoiceDiscount || 0));
  const freight = round2(Number(params.freight || 0));
  const otherCharges = round2(Number(params.otherCharges || 0));
  const crDrNote = round2(Number(params.crDrNote || 0));
  const totalDiscount = round2(lineDiscountTotal + invoiceDiscount);
  const netTaxable = round2(Math.max(0, taxableTotal - invoiceDiscount));

  const unroundedTotal = round2(
    netTaxable + cgstTotal + sgstTotal + igstTotal + cessTotal + freight + otherCharges + crDrNote
  );
  const manualRoundOff =
    params.roundOff !== undefined && params.roundOff !== null && Number.isFinite(Number(params.roundOff))
      ? round2(Number(params.roundOff))
      : null;
  const grandTotal =
    manualRoundOff !== null
      ? round2(unroundedTotal + manualRoundOff)
      : params.roundToRupee !== false
        ? Math.round(unroundedTotal)
        : unroundedTotal;
  const roundOff = round2(grandTotal - unroundedTotal);
  if (grandTotal < 0) {
    throw new Error("Grand total cannot be negative: reduce the credit note or round off");
  }

  return {
    treatment,
    supplyType,
    isRcm: Boolean(params.isRcm),
    lines: calculatedLines,
    subtotal,
    totalDiscount,
    taxableAmount: netTaxable,
    cgstTotal,
    sgstTotal,
    igstTotal,
    cessTotal,
    freight,
    otherCharges,
    crDrNote,
    roundOff,
    grandTotal,
  };
}
