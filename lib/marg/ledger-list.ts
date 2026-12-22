import { Types, type Connection } from "mongoose";
import { getMargLedgerModel } from "@/models/MargErp";

/** A Mongo filter built from user input; shapes vary, so it is kept loose. */
type Cond = Record<string, unknown>;

/**
 * Server-side listing for the Ledger Creation table: search, column filters,
 * sorting, paging, and the filter options (facets) for the column funnels.
 */

const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const blank = (field: string): Cond => ({
  $or: [{ [field]: "" }, { [field]: null }, { [field]: { $exists: false } }],
});
/** Case- and space-insensitive exact match, the way the table shows the value (upper-cased). */
const looseEquals = (field: string, value: string): Cond =>
  value ? { [field]: { $regex: `^\\s*${escapeRegex(value)}\\s*$`, $options: "i" } } : blank(field);

const SEARCH_FIELDS = [
  "name", "mailTo", "city", "state", "address", "pinCode", "contactPerson", "designation",
  "mobile", "phoneOffice", "phoneResidence", "fax", "email", "website", "gstin", "pan", "regNo",
];

/** Older ledgers may lack these fields; the table shows them with these fallbacks. */
const hasGstin = { gstin: { $nin: ["", null] } };

/** One filter key + one ticked value -> a Mongo condition. Ticked values of a key are OR-ed. */
const FILTERS: Record<string, (value: string) => Cond> = {
  group: (v) => ({ group: v }),
  city: (v) => looseEquals("city", v),
  state: (v) => (v ? { state: v } : blank("state")),
  regNo: (v) => looseEquals("regNo", v),
  ledgerType: (v) => {
    if (v === "REGISTERED") return { $or: [{ ledgerType: v }, { $and: [blank("ledgerType"), hasGstin] }] };
    if (v === "UNREGISTERED") return { $or: [{ ledgerType: v }, { $and: [blank("ledgerType"), blank("gstin")] }] };
    return { ledgerType: v };
  },
  gstHeading: (v) => (v === "LOCAL" ? { $or: [{ gstHeading: v }, blank("gstHeading")] } : { gstHeading: v }),
  balancing: (v) =>
    v === "BILL_BY_BILL" ? { $or: [{ balancingMethod: v }, blank("balancingMethod")] } : { balancingMethod: v },
  opening: (v) => {
    if (v === "NONE") return { $or: [{ openingBalance: 0 }, { openingBalance: null }, { openingBalance: { $exists: false } }] };
    if (v === "CR") return { openingBalance: { $gt: 0 }, openingType: "CR" };
    return { openingBalance: { $gt: 0 }, openingType: { $ne: "CR" } };
  },
  hidden: (v) => (v === "YES" ? { isHidden: true } : { isHidden: { $ne: true } }),
};

const SORT_FIELDS: Record<string, string> = {
  name: "name",
  city: "city",
  state: "state",
  contactPerson: "contactPerson",
  email: "email",
  openingBalance: "openingBalance",
  creditLimit: "creditLimit",
  ledgerDate: "ledgerDate",
};

export const LEDGER_FILTER_KEYS = Object.keys(FILTERS);

export type LedgerListParams = {
  tenantId: string | Types.ObjectId;
  companyId?: string | null;
  page: number;
  limit: number;
  search?: string;
  sort?: string | null;
  order?: string | null;
  filters: Record<string, string[]>;
};

export async function listLedgers(conn: Connection, p: LedgerListParams) {
  const Ledger = getMargLedgerModel(conn);
  const base: Cond = { tenantId: p.tenantId };
  if (p.companyId) base.companyId = p.companyId;

  const and: Cond[] = [];
  const q = (p.search || "").trim();
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    and.push({ $or: SEARCH_FIELDS.map((f) => ({ [f]: rx })) });
  }
  for (const [key, values] of Object.entries(p.filters)) {
    const build = FILTERS[key];
    if (!build || values.length === 0) continue;
    and.push({ $or: values.map(build) });
  }
  const query: Cond = and.length ? { ...base, $and: and } : base;

  const known = p.sort ? SORT_FIELDS[p.sort] : undefined;
  const sortField = known || "createdAt";
  const dir = known ? (p.order === "desc" ? -1 : 1) : -1;
  const limit = Math.min(Math.max(1, p.limit || 10), 1000);
  const page = Math.max(1, p.page || 1);

  // aggregate() does not cast ids the way find() does.
  const facetMatch: Record<string, unknown> = { tenantId: new Types.ObjectId(String(p.tenantId)) };
  if (p.companyId && Types.ObjectId.isValid(p.companyId)) facetMatch.companyId = new Types.ObjectId(p.companyId);
  const upperTrim = (field: string) => ({ $toUpper: { $trim: { input: { $ifNull: [`$${field}`, ""] } } } });

  const [data, total, facetDocs] = await Promise.all([
    Ledger.find(query)
      .collation({ locale: "en", strength: 2 })
      .sort({ [sortField]: dir, _id: dir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Ledger.countDocuments(query),
    // Options come from the whole company, so ticking one value never hides the others.
    Ledger.aggregate<Record<string, (string | null)[]>>([
      { $match: facetMatch },
      {
        $group: {
          _id: null,
          city: { $addToSet: upperTrim("city") },
          state: { $addToSet: { $ifNull: ["$state", ""] } },
          regNo: { $addToSet: upperTrim("regNo") },
          gstHeading: { $addToSet: { $ifNull: ["$gstHeading", "LOCAL"] } },
          ledgerType: {
            $addToSet: {
              $ifNull: [
                "$ledgerType",
                { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$gstin", ""] } }, 0] }, "REGISTERED", "UNREGISTERED"] },
              ],
            },
          },
        },
      },
    ]),
  ]);

  const raw = facetDocs[0] || {};
  const facets: Record<string, string[]> = {};
  for (const key of ["city", "state", "regNo", "gstHeading", "ledgerType"]) {
    facets[key] = Array.from(new Set((raw[key] || []).map((v) => v ?? ""))).sort((a, b) =>
      a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)
    );
  }

  return {
    data,
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    facets,
  };
}
