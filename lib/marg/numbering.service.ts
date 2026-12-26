import { Types, type ClientSession, type Connection } from "mongoose";
import {
  getMargVoucherSequenceModel,
  type MargVoucherSequenceType,
} from "@/models/MargAccounting";

const DEFAULT_PREFIXES: Record<MargVoucherSequenceType, string> = {
  SALES: "SB",
  PURCHASE: "PB",
  RECEIPT: "RCT",
  PAYMENT: "PAY",
  CONTRA: "CNT",
  JOURNAL: "JV",
  SALES_RETURN: "CN",
  PURCHASE_RETURN: "DN",
  DEBIT_NOTE: "DN",
  CREDIT_NOTE: "CN",
  EXPENSE: "EXP",
  PROFORMA: "PI",
  QUOTATION: "QT",
};

/** "2026-2027" -> "26-27"; any other label is used as-is. */
export function shortFinancialYear(label: string): string {
  const m = label.match(/^(\d{4})-(\d{4})$/);
  return m ? `${m[1].slice(2)}-${m[2].slice(2)}` : label;
}

/** Company abbreviation made safe for a document number (no slashes or spaces). */
function numberPrefix(abbr: string | undefined, fallback: string): string {
  const clean = (abbr || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean || fallback;
}

export class MargNumberingService {
  /**
   * Next bill number, read like a GST invoice number:
   *   sales:    {company abbreviation}/{FY}/{serial}     e.g. HGT/26-27/1001
   *   purchase: {company abbreviation}/PB/{FY}/{serial}  e.g. HGT/PB/26-27/1001
   * Each serial runs per company, financial year and bill type.
   */
  static async getNextBillNumber(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      financialYearId: string;
      financialYearLabel: string;
      companyAbbreviation?: string;
      companyCode?: string;
      billType: "SALES" | "PURCHASE";
      session?: ClientSession;
    }
  ): Promise<string> {
    const { num } = await this.nextSequence(conn, { ...params, voucherType: params.billType });
    const company = numberPrefix(params.companyAbbreviation, numberPrefix(params.companyCode, params.billType === "SALES" ? "SB" : "CO"));
    const fy = shortFinancialYear(params.financialYearLabel);
    return params.billType === "SALES" ? `${company}/${fy}/${num}` : `${company}/PB/${fy}/${num}`;
  }

  static async getNextVoucherNumber(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      financialYearId: string;
      voucherType: MargVoucherSequenceType;
      prefix?: string;
      startingNumber?: number;
      padding?: number;
      session?: ClientSession;
    }
  ): Promise<string> {
    const { num, prefix, pad } = await this.nextSequence(conn, params);
    return `${prefix}-${String(num).padStart(pad, "0")}`;
  }

  /** Atomically takes the next serial of a sequence (created at startingNumber on first use). */
  private static async nextSequence(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      financialYearId: string;
      voucherType: MargVoucherSequenceType;
      prefix?: string;
      startingNumber?: number;
      padding?: number;
      session?: ClientSession;
    }
  ): Promise<{ num: number; prefix: string; pad: number }> {
    const Seq = getMargVoucherSequenceModel(conn);
    const defaultPrefix = params.prefix || DEFAULT_PREFIXES[params.voucherType] || "DOC";
    const startAt = params.startingNumber ?? 1001;
    const padding = params.padding ?? 4;

    const doc = await Seq.findOneAndUpdate(
      {
        tenantId: new Types.ObjectId(params.tenantId),
        companyId: new Types.ObjectId(params.companyId),
        financialYearId: new Types.ObjectId(params.financialYearId),
        voucherType: params.voucherType,
      },
      {
        $setOnInsert: {
          prefix: defaultPrefix,
          padding,
        },
        $inc: { nextNumber: 1 },
      },
      {
        upsert: true,
        returnDocument: "before",
        session: params.session,
      }
    );

    const num = doc ? doc.nextNumber : startAt;
    if (!doc) {
      // Newly upserted with $inc: 1 -> initialize nextNumber cleanly to startAt + 1
      await Seq.updateOne(
        {
          tenantId: new Types.ObjectId(params.tenantId),
          companyId: new Types.ObjectId(params.companyId),
          financialYearId: new Types.ObjectId(params.financialYearId),
          voucherType: params.voucherType,
        },
        { $set: { nextNumber: startAt + 1 } },
        { session: params.session }
      );
    }

    return { num, prefix: doc?.prefix || defaultPrefix, pad: doc?.padding || padding };
  }
}
