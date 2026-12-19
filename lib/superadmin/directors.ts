import "server-only";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { decryptSecret } from "@/lib/crm/pipeline-scope";

export interface DirectorListParams {
  tenantId: string;
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
  order?: "asc" | "desc";
  /** Return every matching row (up to EXPORT_MAX_ROWS) instead of one page. */
  all?: boolean;
  /** With `all`: include decrypted passwords (export only). */
  includePasswords?: boolean;
}

/** Safety cap on export size and on the "All" page size (PAGE_SIZE_ALL in data-table-pagination). */
export const EXPORT_MAX_ROWS = 5000;

/** Plain-JSON shape shared by the API route and the server-rendered page. */
export interface DirectorRow {
  _id: string;
  name: string;
  email: string;
  roleCode: "DIRECTOR";
  roleTitle: string;
  hierarchyLevel: number;
  organizationName: string;
  isActive: boolean;
  hasStoredPassword: boolean;
  createdAt: string;
  /** Only present on exports that asked for passwords; null when none is stored. */
  password?: string | null;
}

export interface DirectorListResult {
  data: DirectorRow[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    directorCount: number;
  };
}

/** What the page asks for before the user pages, sorts or searches. */
export const DIRECTOR_LIST_DEFAULTS = {
  page: 1,
  limit: 10,
  sort: "createdAt",
  order: "desc",
} as const;

const SORTABLE = new Set([
  "name",
  "email",
  "roleCode",
  "hierarchyLevel",
  "orgUnitName",
  "createdAt",
]);

/** Distinct active organization names for assigning directors. */
export async function listOrganizationNames(tenantId: string): Promise<string[]> {
  const conn = await getCoreConnection();
  const OrgUnit = getOrgUnitModel(conn);
  const names = (await OrgUnit.distinct("organizationName", {
    tenantId,
    isActive: true,
  })) as string[];
  return names
    .map((n) => (n ?? "").trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/** Callers must have already authorized the actor as SuperAdmin. */
export async function listDirectors(
  params: DirectorListParams
): Promise<DirectorListResult> {
  const rawPage = Number(params.page);
  const rawLimit = Number(params.limit);
  const page = params.all
    ? 1
    : Number.isFinite(rawPage)
      ? Math.max(1, Math.floor(rawPage))
      : DIRECTOR_LIST_DEFAULTS.page;
  const limit = params.all
    ? EXPORT_MAX_ROWS
    : Number.isFinite(rawLimit)
      ? Math.min(EXPORT_MAX_ROWS, Math.max(1, Math.floor(rawLimit)))
      : DIRECTOR_LIST_DEFAULTS.limit;
  const search = (params.search ?? "").trim();
  const sortField =
    params.sort && SORTABLE.has(params.sort) ? params.sort : DIRECTOR_LIST_DEFAULTS.sort;
  const order = params.order === "asc" ? 1 : -1;

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const baseFilter: Record<string, unknown> = {
    tenantId: params.tenantId,
    roleCode: "DIRECTOR",
  };
  const filter: Record<string, unknown> = { ...baseFilter };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { email: { $regex: escaped, $options: "i" } },
      { roleTitle: { $regex: escaped, $options: "i" } },
      { orgUnitName: { $regex: escaped, $options: "i" } },
    ];
  }

  const [rows, total, directorCount] = await Promise.all([
    User.find(filter)
      .select("_id name email roleCode roleTitle hierarchyLevel orgUnitName isActive createdAt +passwordEncrypted")
      .sort({ [sortField]: order })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    User.countDocuments(baseFilter),
  ]);

  return {
    // Never ship ciphertext to the client; expose only whether a reveal is possible.
    data: rows.map((row) => ({
      _id: String(row._id),
      name: row.name,
      email: row.email,
      roleCode: "DIRECTOR",
      roleTitle: row.roleTitle,
      hierarchyLevel: row.hierarchyLevel,
      organizationName: row.orgUnitName ?? "",
      isActive: row.isActive,
      hasStoredPassword: Boolean(row.passwordEncrypted),
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : "",
      ...(params.all && params.includePasswords
        ? { password: decryptSecret(row.passwordEncrypted ?? "") || null }
        : {}),
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      directorCount,
    },
  };
}
