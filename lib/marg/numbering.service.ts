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

export class MargNumberingService {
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

    const prefix = doc?.prefix || defaultPrefix;
    const pad = doc?.padding || padding;
    return `${prefix}-${String(num).padStart(pad, "0")}`;
  }
}
