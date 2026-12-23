import type { Connection, Types } from "mongoose";
import { getMargProformaModel } from "@/models/MargProforma";

type Cond = Record<string, unknown>;

const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SORT_FIELDS: Record<string, string> = {
  docNo: "docNo",
  docType: "docType",
  docDate: "docDate",
  ledgerName: "ledgerName",
  grandTotal: "grandTotal",
  status: "status",
};

export type ProformaListParams = {
  tenantId: string | Types.ObjectId;
  companyId?: string | null;
  page?: number;
  limit?: number;
  search?: string;
  sort?: string | null;
  order?: string | null;
  docType?: string | null;
  status?: string | null;
};

export async function listProforma(conn: Connection, p: ProformaListParams) {
  const Proforma = getMargProformaModel(conn);
  const base: Cond = { tenantId: p.tenantId };
  if (p.companyId) base.companyId = p.companyId;
  if (p.docType && (p.docType === "PROFORMA" || p.docType === "QUOTATION")) {
    base.docType = p.docType;
  }
  if (p.status) {
    base.status = p.status;
  }

  const q = (p.search || "").trim();
  const query: Cond = q
    ? {
        ...base,
        $or: [
          { docNo: { $regex: escapeRegex(q), $options: "i" } },
          { ledgerName: { $regex: escapeRegex(q), $options: "i" } },
          { partyGstin: { $regex: escapeRegex(q), $options: "i" } },
          { notes: { $regex: escapeRegex(q), $options: "i" } },
          { convertedBillNo: { $regex: escapeRegex(q), $options: "i" } },
          { "items.itemName": { $regex: escapeRegex(q), $options: "i" } },
        ],
      }
    : base;

  const known = p.sort ? SORT_FIELDS[p.sort] : undefined;
  const sortObj: Record<string, 1 | -1> = known
    ? { [known]: p.order === "desc" ? -1 : 1, _id: -1 }
    : { docDate: -1, createdAt: -1 };

  const limit = Math.min(Math.max(1, Number(p.limit) || 10), 1000);
  const page = Math.max(1, Number(p.page) || 1);

  const [data, total] = await Promise.all([
    Proforma.find(query)
      .sort(sortObj)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Proforma.countDocuments(query),
  ]);

  return {
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
