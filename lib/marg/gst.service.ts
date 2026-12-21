import { Types, type ClientSession, type Connection } from "mongoose";
import { getMargGstRecordModel, type GstSupplyType } from "@/models/MargGstRecord";
import { calculateGstInvoice, type GstLineInput, validateGstin } from "@/lib/marg/gst-math";
import { round2 } from "@/lib/marg/decimal";

export type GstReportType =
  | "GSTR1"
  | "GSTR3B"
  | "HSN"
  | "B2B"
  | "B2C"
  | "RCM"
  | "EXEMPT"
  | "SALES_REGISTER"
  | "PURCHASE_REGISTER";

export class MargGSTService {
  static validateGstin = validateGstin;
  static calculateInvoice = calculateGstInvoice;

  static async recordTaxEntry(
    conn: Connection,
    input: {
      tenantId: string;
      companyId: string;
      financialYearId?: string | null;
      direction: "OUTPUT" | "INPUT";
      docType: "SALES" | "PURCHASE" | "CREDIT_NOTE" | "DEBIT_NOTE";
      sourceDocId: string;
      docNo: string;
      docDate: Date;
      partyId?: string | null;
      partyName: string;
      partyGstin?: string;
      placeOfSupply?: string;
      supplyType?: GstSupplyType;
      isRcm?: boolean;
      calc: ReturnType<typeof calculateGstInvoice>;
    },
    session?: ClientSession
  ) {
    const GstRecord = getMargGstRecordModel(conn);
    const hsnMap = new Map<
      string,
      {
        hsnCode: string;
        qty: number;
        taxableAmount: number;
        cgstAmount: number;
        sgstAmount: number;
        igstAmount: number;
        cessAmount: number;
      }
    >();

    for (const l of input.calc.lines) {
      const hsn = l.hsnCode || "UNSPECIFIED";
      const existing = hsnMap.get(hsn) || {
        hsnCode: hsn,
        qty: 0,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        cessAmount: 0,
      };
      existing.qty += l.qty;
      existing.taxableAmount = round2(existing.taxableAmount + l.taxableAmount);
      existing.cgstAmount = round2(existing.cgstAmount + l.cgstAmount);
      existing.sgstAmount = round2(existing.sgstAmount + l.sgstAmount);
      existing.igstAmount = round2(existing.igstAmount + l.igstAmount);
      existing.cessAmount = round2(existing.cessAmount + l.cessAmount);
      hsnMap.set(hsn, existing);
    }

    const totalTax = round2(
      input.calc.cgstTotal + input.calc.sgstTotal + input.calc.igstTotal + input.calc.cessTotal
    );

    return GstRecord.findOneAndUpdate(
      {
        tenantId: new Types.ObjectId(input.tenantId),
        companyId: new Types.ObjectId(input.companyId),
        sourceDocId: new Types.ObjectId(input.sourceDocId),
        docType: input.docType,
      },
      {
        $set: {
          financialYearId: input.financialYearId ? new Types.ObjectId(input.financialYearId) : null,
          direction: input.direction,
          docNo: input.docNo,
          docDate: input.docDate,
          partyId: input.partyId ? new Types.ObjectId(input.partyId) : null,
          partyName: input.partyName,
          partyGstin: (input.partyGstin || "").trim().toUpperCase(),
          placeOfSupply: input.placeOfSupply || "",
          supplyType: input.supplyType || "REGULAR",
          isRcm: Boolean(input.isRcm),
          isReversed: false,
          taxableAmount: input.calc.taxableAmount,
          cgstAmount: input.calc.cgstTotal,
          sgstAmount: input.calc.sgstTotal,
          igstAmount: input.calc.igstTotal,
          cessAmount: input.calc.cessTotal,
          totalTax,
          invoiceTotal: input.calc.grandTotal,
          hsnSummary: Array.from(hsnMap.values()),
        },
      },
      { upsert: true, returnDocument: "after", session }
    );
  }

  static async markReversed(
    conn: Connection,
    tenantId: string,
    companyId: string,
    sourceDocId: string,
    session?: ClientSession
  ) {
    return getMargGstRecordModel(conn).updateMany(
      { tenantId, companyId, sourceDocId },
      { $set: { isReversed: true } },
      { session }
    );
  }

  static async getGstReport(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      report: GstReportType;
      from?: Date;
      to?: Date;
    }
  ) {
    const query: Record<string, unknown> = {
      tenantId: params.tenantId,
      companyId: params.companyId,
      isReversed: false,
    };
    if (params.from || params.to) {
      const range: Record<string, Date> = {};
      if (params.from) range.$gte = params.from;
      if (params.to) range.$lte = params.to;
      query.docDate = range;
    }

    const records = await getMargGstRecordModel(conn).find(query).sort({ docDate: -1 }).lean();

    if (params.report === "B2B") {
      return records.filter((r) => r.direction === "OUTPUT" && Boolean(r.partyGstin));
    }
    if (params.report === "B2C") {
      return records.filter((r) => r.direction === "OUTPUT" && !r.partyGstin);
    }
    if (params.report === "RCM") {
      return records.filter((r) => r.isRcm);
    }
    if (params.report === "EXEMPT") {
      return records.filter((r) => r.supplyType === "EXEMPT" || r.supplyType === "NIL_RATED");
    }
    if (params.report === "SALES_REGISTER") {
      return records.filter((r) => r.docType === "SALES" || r.docType === "CREDIT_NOTE");
    }
    if (params.report === "PURCHASE_REGISTER") {
      return records.filter((r) => r.docType === "PURCHASE" || r.docType === "DEBIT_NOTE");
    }
    if (params.report === "HSN") {
      const map = new Map<
        string,
        { hsnCode: string; qty: number; taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; cessAmount: number }
      >();
      for (const r of records) {
        for (const h of r.hsnSummary || []) {
          const cur = map.get(h.hsnCode) || { ...h, qty: 0, taxableAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, cessAmount: 0 };
          cur.qty += h.qty;
          cur.taxableAmount = round2(cur.taxableAmount + h.taxableAmount);
          cur.cgstAmount = round2(cur.cgstAmount + h.cgstAmount);
          cur.sgstAmount = round2(cur.sgstAmount + h.sgstAmount);
          cur.igstAmount = round2(cur.igstAmount + h.igstAmount);
          cur.cessAmount = round2(cur.cessAmount + h.cessAmount);
          map.set(h.hsnCode, cur);
        }
      }
      return Array.from(map.values());
    }
    if (params.report === "GSTR3B") {
      const outSales = records.filter((r) => r.docType === "SALES");
      const outCr = records.filter((r) => r.docType === "CREDIT_NOTE");
      const inPurch = records.filter((r) => r.docType === "PURCHASE");
      const inDr = records.filter((r) => r.docType === "DEBIT_NOTE");

      const sumTax = (arr: typeof records) => ({
        taxable: round2(arr.reduce((s, r) => s + r.taxableAmount, 0)),
        cgst: round2(arr.reduce((s, r) => s + r.cgstAmount, 0)),
        sgst: round2(arr.reduce((s, r) => s + r.sgstAmount, 0)),
        igst: round2(arr.reduce((s, r) => s + r.igstAmount, 0)),
        cess: round2(arr.reduce((s, r) => s + r.cessAmount, 0)),
      });

      const sOut = sumTax(outSales);
      const cOut = sumTax(outCr);
      const pIn = sumTax(inPurch);
      const dIn = sumTax(inDr);

      const netOutput = {
        taxable: round2(sOut.taxable - cOut.taxable),
        cgst: round2(sOut.cgst - cOut.cgst),
        sgst: round2(sOut.sgst - cOut.sgst),
        igst: round2(sOut.igst - cOut.igst),
        cess: round2(sOut.cess - cOut.cess),
      };
      const netItc = {
        taxable: round2(pIn.taxable - dIn.taxable),
        cgst: round2(pIn.cgst - dIn.cgst),
        sgst: round2(pIn.sgst - dIn.sgst),
        igst: round2(pIn.igst - dIn.igst),
        cess: round2(pIn.cess - dIn.cess),
      };

      return {
        outwardSupplies: netOutput,
        eligibleItc: netItc,
        netPayable: {
          cgst: round2(Math.max(0, netOutput.cgst - netItc.cgst)),
          sgst: round2(Math.max(0, netOutput.sgst - netItc.sgst)),
          igst: round2(Math.max(0, netOutput.igst - netItc.igst)),
          cess: round2(Math.max(0, netOutput.cess - netItc.cess)),
        },
        rcmCount: records.filter((r) => r.isRcm).length,
      };
    }

    // Default: GSTR1 working summary
    const outward = records.filter((r) => r.direction === "OUTPUT");
    return {
      b2b: outward.filter((r) => Boolean(r.partyGstin)),
      b2c: outward.filter((r) => !r.partyGstin),
      creditNotes: outward.filter((r) => r.docType === "CREDIT_NOTE"),
      exemptOrNil: outward.filter((r) => r.supplyType === "EXEMPT" || r.supplyType === "NIL_RATED"),
    };
  }
}

export type { GstLineInput };
