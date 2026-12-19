import "server-only";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { decryptSecret } from "@/lib/crm/pipeline-scope";
import type { SessionUser } from "@/types/auth.types";

export interface BranchUserNode {
  _id: unknown;
  name: string;
  roleCode: string;
  department: string;
  hierarchyLevel: number;
  managerId?: unknown;
}

/** Walk up managerId links (max 6 hops) to the owning L1 Director. */
export function findDirectorAncestor(
  startManagerId: unknown,
  nodeMap: Map<string, BranchUserNode>
): { directorId: string; directorName: string } | null {
  let currId = startManagerId ? String(startManagerId) : "";
  for (let i = 0; i < 6 && currId; i++) {
    const node = nodeMap.get(currId);
    if (!node) break;
    if (node.hierarchyLevel === 1) {
      return { directorId: String(node._id), directorName: node.name };
    }
    currId = node.managerId ? String(node.managerId) : "";
  }
  return null;
}

export interface AdminSetupListParams {
  actor: Pick<
    SessionUser,
    "tenantId" | "hierarchyLevel" | "department" | "orgUnitName" | "companyId"
  >;
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
  order?: "asc" | "desc";
  filters?: AdminSetupFilters;
  /** Return every matching row (up to 5000) for Excel/PDF export. */
  all?: boolean;
  /** With `all`: include decrypted passwords (export only). */
  includePasswords?: boolean;
}

/**
 * Excel-style column filters: each key lists the values to keep. A missing or
 * empty list means "no filter". "" stands for blank cells.
 */
export interface AdminSetupFilters {
  role?: string[];
  department?: string[];
  orgUnit?: string[];
  company?: string[];
  director?: string[];
  status?: ("active" | "suspended")[];
}

export const ADMIN_SETUP_FILTER_KEYS = [
  "role",
  "department",
  "orgUnit",
  "company",
  "director",
  "status",
] as const;

export interface FilterOption {
  value: string;
  label: string;
}

/** Every value present in each filterable column, within the actor's scope. */
export type AdminSetupFacets = Record<keyof AdminSetupFilters, FilterOption[]>;

export interface AdminUserRow {
  _id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  department: string;
  tier: "CEO" | "CSUITE" | "DEPARTMENT_HEAD";
  hierarchyLevel: number;
  orgUnitId?: string;
  orgUnitName?: string;
  companyId?: string | null;
  companyName?: string;
  directorId?: string;
  directorName?: string;
  isActive: boolean;
  hasStoredPassword: boolean;
  createdAt: string;
  /** Only present on exports that asked for passwords; null when none is stored. */
  password?: string | null;
}

export interface AdminSetupOrgUnitOption {
  _id: string;
  organizationName?: string;
  name: string;
}

export interface AdminSetupDirectorOption {
  _id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  department: string;
}

export interface AdminSetupListResult {
  data: AdminUserRow[];
  meta: { page: number; limit: number; total: number; totalPages: number };
  options: {
    orgUnits: AdminSetupOrgUnitOption[];
    directors: AdminSetupDirectorOption[];
  };
  facets: AdminSetupFacets;
}

export const ADMIN_SETUP_LIST_DEFAULTS = {
  page: 1,
  limit: 10,
  sort: "hierarchyLevel",
  order: "asc",
} as const;

const SORTABLE = new Set(["name", "email", "roleCode", "department", "hierarchyLevel", "createdAt"]);

/**
 * L2-L4 admin profiles visible to the actor. Callers must already have
 * authorized the actor (level <= 3). The result is plain JSON, identical for
 * the API route and the server-rendered page.
 */
export async function listAdminProfiles(
  params: AdminSetupListParams
): Promise<AdminSetupListResult> {
  const { actor } = params;
  const rawPage = Number(params.page);
  const rawLimit = Number(params.limit);
  const page = params.all
    ? 1
    : Number.isFinite(rawPage)
      ? Math.max(1, Math.floor(rawPage))
      : ADMIN_SETUP_LIST_DEFAULTS.page;
  const limit = params.all
    ? 5000
    : Number.isFinite(rawLimit)
      ? Math.min(5000, Math.max(1, Math.floor(rawLimit)))
      : ADMIN_SETUP_LIST_DEFAULTS.limit;
  const search = (params.search ?? "").trim();
  const sortField =
    params.sort && SORTABLE.has(params.sort) ? params.sort : ADMIN_SETUP_LIST_DEFAULTS.sort;
  const order = params.order === "desc" ? -1 : 1;

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const scope: Record<string, unknown> = {
    tenantId: actor.tenantId,
    hierarchyLevel: { $in: [2, 3, 4] },
  };

  // L1 Director sees their organization's L2/L3/L4
  if (actor.hierarchyLevel === 1 && actor.orgUnitName) {
    scope.$or = [
      { orgUnitName: actor.orgUnitName },
      { orgUnitName: { $regex: `— ${actor.orgUnitName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$` } },
    ];
  }
  // L2 CEO with assigned company sees only L3/L4 inside their company
  if (actor.hierarchyLevel === 2 && actor.companyId) {
    scope.hierarchyLevel = { $in: [3, 4] };
    scope.companyId = actor.companyId;
  }
  // L3 C-Suite only sees L4 inside their own department (and company if scoped)
  if (actor.hierarchyLevel === 3) {
    scope.hierarchyLevel = 4;
    scope.department = actor.department;
    if (actor.companyId) scope.companyId = actor.companyId;
  }

  // Hierarchy nodes are needed both to filter by Director and to label rows.
  const [orgUnits, allHierarchyNodes] = await Promise.all([
    OrgUnit.find({ tenantId: actor.tenantId, isActive: true })
      .sort({ name: 1 })
      .lean(),
    User.find({
      tenantId: actor.tenantId,
      hierarchyLevel: { $in: [1, 2, 3, 4] },
      isActive: true,
    })
      .select("_id name email roleCode roleTitle department hierarchyLevel managerId")
      .sort({ hierarchyLevel: 1, name: 1 })
      .lean(),
  ]);
  const nodeMap = new Map(
    (allHierarchyNodes as BranchUserNode[]).map((n) => [String(n._id), n])
  );
  const directors = allHierarchyNodes.filter((n) => n.hierarchyLevel === 1);

  const conditions: Record<string, unknown>[] = [scope];
  const f = params.filters ?? {};

  if (f.role?.length) conditions.push({ roleCode: { $in: f.role } });
  if (f.department?.length) conditions.push({ department: { $in: f.department } });
  if (f.orgUnit?.length) {
    // "" = blank: matches empty strings, null and missing fields alike.
    const values = f.orgUnit.flatMap((v) => (v === "" ? ["", null] : [v]));
    conditions.push({ orgUnitName: { $in: values } });
  }
  if (f.company?.length) {
    const values = f.company.flatMap((v) => (v === "" ? ["", null] : [v]));
    conditions.push({ companyName: { $in: values } });
  }
  if (f.status?.length === 1) {
    conditions.push({ isActive: f.status[0] === "active" });
  }
  if (f.director?.length) {
    // Director is derived by walking managerId links, not stored, so resolve
    // which in-scope profiles fall under the selected directors (or none).
    const wanted = new Set(f.director);
    const candidates = await User.find(scope).select("_id managerId").lean();
    const ids = candidates
      .filter((c) => wanted.has(findDirectorAncestor(c.managerId, nodeMap)?.directorId ?? ""))
      .map((c) => c._id);
    conditions.push({ _id: { $in: ids } });
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    conditions.push({ $or: [
      { name: { $regex: escaped, $options: "i" } },
      { email: { $regex: escaped, $options: "i" } },
      { roleCode: { $regex: escaped, $options: "i" } },
      { roleTitle: { $regex: escaped, $options: "i" } },
      { department: { $regex: escaped, $options: "i" } },
      { orgUnitName: { $regex: escaped, $options: "i" } },
      { companyName: { $regex: escaped, $options: "i" } },
    ] });
  }

  const filter = conditions.length === 1 ? scope : { $and: conditions };

  const [rows, total, facets] = await Promise.all([
    User.find(filter)
      .select("-passwordHash +passwordEncrypted")
      .sort({ [sortField]: order, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    buildFacets(User, scope, nodeMap, directors),
  ]);

  const enrichedRows = rows.map(({ passwordEncrypted, ...row }) => {
    const anc = findDirectorAncestor(row.managerId, nodeMap);
    return {
      ...row,
      // Never ship ciphertext to the client; expose only whether a reveal is possible.
      hasStoredPassword: Boolean(passwordEncrypted),
      directorId: anc?.directorId ?? "",
      directorName: anc?.directorName ?? "",
      ...(params.all && params.includePasswords
        ? { password: decryptSecret(passwordEncrypted ?? "") || null }
        : {}),
    };
  });

  // Round-trip through JSON so ObjectIds and Dates become strings, exactly as
  // the API response has always serialized them.
  return JSON.parse(
    JSON.stringify({
      data: enrichedRows,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      options: { orgUnits, directors },
      facets,
    })
  ) as AdminSetupListResult;
}

/**
 * Distinct values per filterable column across the actor's whole scope (not
 * just the current page), so the checklist always offers every value.
 */
async function buildFacets(
  User: ReturnType<typeof getUserModel>,
  scope: Record<string, unknown>,
  nodeMap: Map<string, BranchUserNode>,
  directors: { _id: unknown; name: string }[]
): Promise<AdminSetupFacets> {
  const [roles, departments, orgUnitNames, companyNames, managerIds, statuses] = await Promise.all([
    // find() (not aggregate) so Mongoose casts the string tenantId in scope.
    User.find(scope).select("roleCode hierarchyLevel -_id").lean(),
    User.distinct("department", scope),
    User.distinct("orgUnitName", scope),
    User.distinct("companyName", scope),
    User.distinct("managerId", scope),
    User.distinct("isActive", scope),
  ]);

  const directorIds = new Set(
    (managerIds as unknown[]).map(
      (m) => findDirectorAncestor(m, nodeMap)?.directorId ?? ""
    )
  );
  const blank = (values: unknown[]) =>
    values.some((v) => v === "" || v === null || v === undefined);

  return {
    role: [
      ...new Map(
        roles
          .slice()
          .sort(
            (a, b) =>
              a.hierarchyLevel - b.hierarchyLevel || a.roleCode.localeCompare(b.roleCode)
          )
          .map((r) => [
            r.roleCode,
            { value: r.roleCode, label: `L${r.hierarchyLevel} · ${r.roleCode}` },
          ])
      ).values(),
    ],
    department: (departments as string[])
      .filter(Boolean)
      .sort()
      .map((d) => ({ value: d, label: d })),
    orgUnit: [
      ...(orgUnitNames as (string | null)[])
        .filter((n): n is string => Boolean(n))
        .sort((a, b) => a.localeCompare(b))
        .map((n) => ({ value: n, label: n })),
      ...(blank(orgUnitNames as unknown[]) ? [{ value: "", label: "(Blanks)" }] : []),
    ],
    company: [
      ...(companyNames as (string | null)[])
        .filter((n): n is string => Boolean(n))
        .sort((a, b) => a.localeCompare(b))
        .map((n) => ({ value: n, label: n })),
      ...(blank(companyNames as unknown[]) ? [{ value: "", label: "(Blanks)" }] : []),
    ],
    director: [
      ...directors
        .filter((d) => directorIds.has(String(d._id)))
        .map((d) => ({ value: String(d._id), label: d.name })),
      ...(directorIds.has("") ? [{ value: "", label: "(Blanks)" }] : []),
    ],
    status: (statuses as boolean[])
      .sort((a, b) => Number(b) - Number(a))
      .map((active) => ({
        value: active ? "active" : "suspended",
        label: active ? "Active" : "Suspended",
      })),
  };
}
