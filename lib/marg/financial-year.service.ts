import { Types, type ClientSession, type Connection } from "mongoose";
import { getMargCompanyModel } from "@/models/MargErp";
import { getMargFinancialYearModel, type IMargFinancialYear } from "@/models/MargAccounting";

function parseFinancialYearDates(label: string): { startDate: Date; endDate: Date } {
  const match = label.match(/^(\d{4})-(\d{4})$/);
  if (match) {
    const startYr = Number(match[1]);
    const endYr = Number(match[2]);
    return {
      startDate: new Date(Date.UTC(startYr, 3, 1, 0, 0, 0, 0)), // April 1
      endDate: new Date(Date.UTC(endYr, 2, 31, 23, 59, 59, 999)), // March 31
    };
  }
  const now = new Date();
  const yr = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return {
    startDate: new Date(Date.UTC(yr, 3, 1, 0, 0, 0, 0)),
    endDate: new Date(Date.UTC(yr + 1, 2, 31, 23, 59, 59, 999)),
  };
}

export class MargFinancialYearService {
  static async list(conn: Connection, tenantId: string, companyId: string) {
    return getMargFinancialYearModel(conn)
      .find({ tenantId, companyId })
      .sort({ startDate: -1 })
      .lean();
  }

  static async ensureActive(
    conn: Connection,
    tenantId: string,
    companyId: string,
    txDate?: Date,
    session?: ClientSession
  ): Promise<IMargFinancialYear> {
    const FY = getMargFinancialYearModel(conn);

    if (txDate) {
      const matching = await FY.findOne({
        tenantId,
        companyId,
        startDate: { $lte: txDate },
        endDate: { $gte: txDate },
      }).session(session ?? null);
      if (matching) return matching;
    }

    const active = await FY.findOne({ tenantId, companyId, isActive: true }).session(session ?? null);
    if (active) return active;

    const existingAny = await FY.findOne({ tenantId, companyId })
      .sort({ startDate: -1 })
      .session(session ?? null);
    if (existingAny) {
      existingAny.isActive = true;
      await existingAny.save({ session });
      return existingAny;
    }

    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId })
      .session(session ?? null)
      .lean();
    const label = company?.financialYear || "2026-2027";
    const { startDate, endDate } = parseFinancialYearDates(label);

    const [created] = await FY.create(
      [
        {
          tenantId: new Types.ObjectId(tenantId),
          companyId: new Types.ObjectId(companyId),
          label,
          startDate,
          endDate,
          isActive: true,
          isLocked: false,
          isClosed: false,
        },
      ],
      { session }
    );
    return created;
  }

  static assertPeriodOpen(fy: Pick<IMargFinancialYear, "label" | "isLocked" | "isClosed">) {
    if (fy.isClosed) {
      throw new Error(`Financial Year ${fy.label} is closed. Reopen it before posting.`);
    }
    if (fy.isLocked) {
      throw new Error(`Financial Year ${fy.label} is locked. Unlock it before posting.`);
    }
  }

  static async create(
    conn: Connection,
    input: {
      tenantId: string;
      companyId: string;
      label: string;
      startDate?: string | Date;
      endDate?: string | Date;
      isActive?: boolean;
    }
  ) {
    const FY = getMargFinancialYearModel(conn);
    const parsed = parseFinancialYearDates(input.label);
    const startDate = input.startDate ? new Date(input.startDate) : parsed.startDate;
    const endDate = input.endDate ? new Date(input.endDate) : parsed.endDate;

    if (startDate >= endDate) {
      throw new Error("Financial year startDate must be before endDate");
    }

    if (input.isActive) {
      await FY.updateMany(
        { tenantId: input.tenantId, companyId: input.companyId },
        { $set: { isActive: false } }
      );
    }

    return FY.create({
      tenantId: input.tenantId,
      companyId: input.companyId,
      label: input.label.trim(),
      startDate,
      endDate,
      isActive: Boolean(input.isActive),
      isLocked: false,
      isClosed: false,
    });
  }

  static async activate(conn: Connection, tenantId: string, companyId: string, id: string) {
    const FY = getMargFinancialYearModel(conn);
    const target = await FY.findOne({ _id: id, tenantId, companyId });
    if (!target) throw new Error("Financial year not found");

    await FY.updateMany({ tenantId, companyId }, { $set: { isActive: false } });
    target.isActive = true;
    await target.save();
    return target;
  }

  static async setLock(conn: Connection, tenantId: string, companyId: string, id: string, isLocked: boolean) {
    const FY = getMargFinancialYearModel(conn);
    const updated = await FY.findOneAndUpdate(
      { _id: id, tenantId, companyId },
      { $set: { isLocked } },
      { returnDocument: "after" }
    ).lean();
    if (!updated) throw new Error("Financial year not found");
    return updated;
  }

  static async close(conn: Connection, tenantId: string, companyId: string, id: string, userId: string) {
    const FY = getMargFinancialYearModel(conn);
    const updated = await FY.findOneAndUpdate(
      { _id: id, tenantId, companyId },
      { $set: { isClosed: true, isLocked: true, closedAt: new Date(), closedById: userId } },
      { returnDocument: "after" }
    ).lean();
    if (!updated) throw new Error("Financial year not found");
    return updated;
  }

  static async reopen(conn: Connection, tenantId: string, companyId: string, id: string) {
    const FY = getMargFinancialYearModel(conn);
    const updated = await FY.findOneAndUpdate(
      { _id: id, tenantId, companyId },
      { $set: { isClosed: false, isLocked: false, closedAt: null, closedById: "" } },
      { returnDocument: "after" }
    ).lean();
    if (!updated) throw new Error("Financial year not found");
    return updated;
  }
}
