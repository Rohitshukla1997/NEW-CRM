import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getAuditEventModel } from "@/models/AuditEvent";
import { guardApiRoute } from "@/lib/auth/policy";
import { decryptSecret, encryptSecret } from "@/lib/crm/pipeline-scope";
import type { DepartmentCode } from "@/types/auth.types";

const MEMBER_TIERS = ["MANAGER", "TEAM_LEAD", "STAFF"] as const;
type MemberTier = (typeof MEMBER_TIERS)[number];

const CreateMemberSchema = z.object({
  employeeId: z.string().trim().optional(),
  name: z.string().min(2, "Full name is required").trim(),
  email: z.string().email("Valid email is required"),
  mobile: z.string().trim().optional().default(""),
  password: z.string().min(6, "Password must be at least 6 characters"),
  tier: z.enum(MEMBER_TIERS),
  roleCode: z.string().min(2).optional(),
  roleTitle: z.string().min(2, "Designation / Role Title is required").trim(),
  teamName: z.string().trim().optional().default(""),
  reportingTo: z.string().optional().nullable(),
});

const PatchMemberSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).trim().optional(),
  email: z.string().email().optional(),
  mobile: z.string().trim().optional(),
  tier: z.enum(MEMBER_TIERS).optional(),
  roleCode: z.string().min(2).optional(),
  roleTitle: z.string().min(2).trim().optional(),
  teamName: z.string().trim().optional(),
  reportingTo: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).optional(),
});

function tierToLevel(tier: MemberTier): number {
  if (tier === "MANAGER") return 5;
  if (tier === "TEAM_LEAD") return 6;
  return 7;
}

function defaultRoleCode(tier: MemberTier): string {
  if (tier === "MANAGER") return "MANAGER";
  if (tier === "TEAM_LEAD") return "TEAM_LEAD";
  return "STAFF";
}

function getModulesForMemberTier(tier: MemberTier, dept: string): string[] {
  const base = ["overview", "tasks", "reports"];
  if (tier === "MANAGER") {
    base.push("members", "users");
  } else if (tier === "TEAM_LEAD") {
    base.push("members");
  }
  if (dept.includes("SALES") || dept.includes("MARKETING")) {
    base.push("leads", "deals", "contacts", "orders");
  }
  if (dept.includes("OPERATIONS") || dept.includes("SUPPORT") || dept.includes("SERVICE")) {
    base.push("orders", "support", "telemetry");
  }
  if (dept.includes("ENG") || dept.includes("IT") || dept.includes("AI") || dept.includes("DEV")) {
    base.push("engineering");
  }
  if (dept.includes("FIN") || dept.includes("ACCOUNT")) {
    base.push("billing", "finance");
  }
  if (dept.includes("HR")) {
    base.push("hr");
  }
  return Array.from(new Set(base));
}

function canActorManageMember(
  actorLevel: number,
  targetLevel: number
): { ok: boolean; reason?: string } {
  if (actorLevel >= 6) {
    return {
      ok: false,
      reason: "Team Lead (L6) and Staff (L7) cannot create or modify member accounts",
    };
  }
  if (targetLevel <= actorLevel) {
    return {
      ok: false,
      reason: `Hierarchy violation: Level ${actorLevel} cannot manage Level ${targetLevel}`,
    };
  }
  if (actorLevel === 5 && targetLevel < 6) {
    return {
      ok: false,
      reason: "Manager (L5) can only create or manage Team Lead (L6) and Staff (L7)",
    };
  }
  return { ok: true };
}

interface TreeNodeInput {
  _id: unknown;
  name: string;
  email: string;
  employeeId?: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  department: string;
  orgUnitName?: string;
  teamName?: string;
  managerId?: unknown;
  isActive: boolean;
}

interface HierarchyTreeNode {
  _id: string;
  name: string;
  email: string;
  employeeId?: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  orgUnitName?: string;
  teamName?: string;
  isActive: boolean;
  children: HierarchyTreeNode[];
}

function collectDescendantIds(rootId: string, nodes: TreeNodeInput[]): Set<string> {
  const byManager = new Map<string, string[]>();
  for (const n of nodes) {
    const mId = n.managerId ? String(n.managerId) : "";
    if (!mId) continue;
    const list = byManager.get(mId) ?? [];
    list.push(String(n._id));
    byManager.set(mId, list);
  }
  const visited = new Set<string>();
  const queue = [...(byManager.get(rootId) ?? [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const child of byManager.get(curr) ?? []) {
      queue.push(child);
    }
  }
  return visited;
}

function buildHierarchyTree(
  nodes: TreeNodeInput[],
  actorLevel: number,
  actorId: string
): HierarchyTreeNode[] {
  const byId = new Map<string, HierarchyTreeNode>();
  const parentMap = new Map<string, string>();

  for (const n of nodes) {
    const id = String(n._id);
    byId.set(id, {
      _id: id,
      name: n.name,
      email: n.email,
      employeeId: n.employeeId,
      roleCode: n.roleCode,
      roleTitle: n.roleTitle,
      tier: n.tier,
      hierarchyLevel: n.hierarchyLevel,
      orgUnitName: n.orgUnitName,
      teamName: n.teamName,
      isActive: n.isActive,
      children: [],
    });
    if (n.managerId) parentMap.set(id, String(n.managerId));
  }

  const roots: HierarchyTreeNode[] = [];
  for (const [id, node] of byId.entries()) {
    const pId = parentMap.get(id);
    const parent = pId ? byId.get(pId) : undefined;
    if (parent && pId !== id) {
      parent.children.push(node);
    } else if (
      (actorLevel >= 4 && id === actorId) ||
      (actorLevel < 4 && node.hierarchyLevel === 4) ||
      !parent
    ) {
      roots.push(node);
    }
  }

  if (actorLevel >= 4) {
    const actorRoot = byId.get(actorId);
    if (actorRoot) return [actorRoot];
  }
  return roots.filter((r) => r.hierarchyLevel >= 4 || r.children.length > 0);
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Member",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 6) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Staff (L7) cannot access Member Management" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const isExport = searchParams.get("export") === "1";
  const includePasswords = isExport && searchParams.get("includePasswords") === "1";
  const page = isExport ? 1 : Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = isExport
    ? 5000
    : Math.min(5000, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const tierFilter = (searchParams.get("tier") ?? "ALL").toUpperCase();
  const tiersParam = (searchParams.get("tiers") ?? "").toUpperCase();
  const sort = searchParams.get("sort") ?? "hierarchyLevel";
  const order = searchParams.get("order") === "desc" ? -1 : 1;

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const allScopeNodes = (await User.find({
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [4, 5, 6, 7] },
  })
    .select(
      "_id name email employeeId mobile roleCode roleTitle tier hierarchyLevel department orgUnitId orgUnitName companyId companyName teamName managerId isActive createdAt"
    )
    .sort({ hierarchyLevel: 1, name: 1 })
    .lean()) as (TreeNodeInput & {
    mobile?: string;
    orgUnitId?: unknown;
    companyId?: unknown;
    companyName?: string;
    createdAt: Date;
  })[];

  // Determine which members are visible to the logged-in actor
  let allowedIds: Set<string> | null = null;
  if (guard.user.hierarchyLevel >= 4) {
    const descendantIds = collectDescendantIds(guard.user.id, allScopeNodes);
    if (guard.user.hierarchyLevel === 4) {
      // Dept Head sees all L5/L6/L7 in their reporting tree OR same orgUnit/department
      allowedIds = new Set(descendantIds);
      for (const n of allScopeNodes) {
        if (n.hierarchyLevel <= 4) continue;
        const sameOrg =
          guard.user.orgUnitId &&
          n.orgUnitId &&
          String(n.orgUnitId) === guard.user.orgUnitId;
        const sameDept = n.department === guard.user.department;
        if (sameOrg || sameDept) allowedIds.add(String(n._id));
      }
    } else {
      // L5 Manager & L6 Team Lead only see their reporting subtree
      allowedIds = descendantIds;
    }
  } else if (guard.user.hierarchyLevel === 3 && guard.user.orgUnitName) {
    // L3 C-Suite scoped to their Organization
    allowedIds = new Set(
      allScopeNodes
        .filter(
          (n) =>
            n.orgUnitName === guard.user.orgUnitName ||
            n.orgUnitName?.endsWith(`— ${guard.user.orgUnitName}`)
        )
        .map((n) => String(n._id))
    );
  }

  const filter: Record<string, unknown> = {
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [5, 6, 7] },
  };
  if (allowedIds) {
    filter._id = { $in: Array.from(allowedIds) };
  }

  // Build column facets from the base scope before applying column filters
  const facetScope: Record<string, unknown> = { ...filter };
  const companyFilters = searchParams.getAll("company");
  const roleFilters = searchParams.getAll("role");
  const tierColFilters = searchParams.getAll("tierCol");
  const levelFilters = searchParams.getAll("level");
  const reportingToFilters = searchParams.getAll("reportingTo");
  const orgUnitFilters = searchParams.getAll("orgUnit");
  const statusFilters = searchParams
    .getAll("status")
    .filter((v): v is "active" | "suspended" => v === "active" || v === "suspended");

  // Single-credential reveal: ?revealId=<memberId>
  const revealId = searchParams.get("revealId");
  if (revealId) {
    if (allowedIds && !allowedIds.has(revealId)) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    const target = await User.findOne({
      _id: revealId,
      tenantId: guard.user.tenantId,
      hierarchyLevel: { $in: [5, 6, 7] },
    })
      .select("+passwordEncrypted email")
      .lean();
    if (!target) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    const password = decryptSecret(target.passwordEncrypted ?? "");
    return NextResponse.json({
      data: { username: target.email, password: password || null },
    });
  }
  if (tierFilter !== "ALL" && MEMBER_TIERS.includes(tierFilter as MemberTier)) {
    filter.tier = tierFilter;
    facetScope.tier = tierFilter;
  } else if (tiersParam) {
    const validTiers = tiersParam
      .split(",")
      .map((t) => t.trim())
      .filter((t) => MEMBER_TIERS.includes(t as MemberTier));
    if (validTiers.length > 0) {
      filter.tier = { $in: validTiers };
      facetScope.tier = { $in: validTiers };
    }
  }
  const andConditions: Record<string, unknown>[] = [];
  if (companyFilters.length > 0) {
    const values = companyFilters.flatMap((v) => (v === "" ? ["", null] : [v]));
    andConditions.push({ companyName: { $in: values } });
  }
  if (roleFilters.length > 0) {
    const values = roleFilters.flatMap((v) => (v === "" ? ["", null] : [v]));
    andConditions.push({ roleTitle: { $in: values } });
  }
  if (tierColFilters.length > 0) {
    andConditions.push({ tier: { $in: tierColFilters } });
  }
  if (levelFilters.length > 0) {
    const nums = levelFilters.map(Number).filter((n) => Number.isFinite(n));
    if (nums.length > 0) andConditions.push({ hierarchyLevel: { $in: nums } });
  }
  if (reportingToFilters.length > 0) {
    const values = reportingToFilters.flatMap((v) => (v === "" ? ["", null] : [v]));
    andConditions.push({ managerId: { $in: values } });
  }
  if (orgUnitFilters.length > 0) {
    const values = orgUnitFilters.flatMap((v) => (v === "" ? ["", null] : [v]));
    andConditions.push({ orgUnitName: { $in: values } });
  }
  if (statusFilters.length === 1) {
    andConditions.push({ isActive: statusFilters[0] === "active" });
  }
  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { employeeId: { $regex: search, $options: "i" } },
      { roleTitle: { $regex: search, $options: "i" } },
      { teamName: { $regex: search, $options: "i" } },
      { orgUnitName: { $regex: search, $options: "i" } },
      { companyName: { $regex: search, $options: "i" } },
    ];
  }

  const allowedSort = new Set([
    "name",
    "email",
    "employeeId",
    "hierarchyLevel",
    "createdAt",
  ]);
  const sortField = allowedSort.has(sort) ? sort : "hierarchyLevel";

  const [
    rows,
    total,
    companyNames,
    roleTitles,
    tierValues,
    levelValues,
    managerIds,
    orgUnitNames,
    statusValues,
  ] = await Promise.all([
    User.find(filter)
      .select("+passwordEncrypted -passwordHash")
      .sort({ [sortField]: order, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    User.distinct("companyName", facetScope),
    User.distinct("roleTitle", facetScope),
    User.distinct("tier", facetScope),
    User.distinct("hierarchyLevel", facetScope),
    User.distinct("managerId", facetScope),
    User.distinct("orgUnitName", facetScope),
    User.distinct("isActive", facetScope),
  ]);

  const nodeById = new Map(allScopeNodes.map((n) => [String(n._id), n]));
  const enrichedRows = rows.map(({ passwordEncrypted, ...r }) => {
    const mgr = r.managerId ? nodeById.get(String(r.managerId)) : undefined;
    return {
      ...r,
      hasStoredPassword: Boolean(passwordEncrypted),
      reportingTo: r.managerId ? String(r.managerId) : "",
      reportingToName: mgr?.name ?? "",
      reportingToTier: mgr?.tier ?? "",
      ...(includePasswords
        ? { password: decryptSecret(passwordEncrypted ?? "") || null }
        : {}),
    };
  });

  // Valid reporting managers (L4, L5, L6) within actor's scope
  const reportingManagers = allScopeNodes.filter((n) => {
    if (!n.isActive || n.hierarchyLevel > 6) return false;
    if (guard.user.hierarchyLevel >= 4) {
      return String(n._id) === guard.user.id || (allowedIds?.has(String(n._id)) ?? false);
    }
    if (guard.user.hierarchyLevel === 3 && guard.user.orgUnitName) {
      return (
        n.orgUnitName === guard.user.orgUnitName ||
        n.orgUnitName?.endsWith(`— ${guard.user.orgUnitName}`)
      );
    }
    return true;
  });

  const treeNodes =
    allowedIds !== null
      ? allScopeNodes.filter(
          (n) => String(n._id) === guard.user.id || allowedIds!.has(String(n._id))
        )
      : allScopeNodes;

  return NextResponse.json({
    data: enrichedRows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    facets: {
      company: [
        ...(companyNames as (string | null)[])
          .filter((n): n is string => Boolean(n))
          .sort((a, b) => a.localeCompare(b))
          .map((n) => ({ value: n, label: n })),
        ...((companyNames as unknown[]).some(
          (v) => v === "" || v === null || v === undefined
        )
          ? [{ value: "", label: "(Blanks)" }]
          : []),
      ],
      role: [
        ...(roleTitles as (string | null)[])
          .filter((n): n is string => Boolean(n))
          .sort((a, b) => a.localeCompare(b))
          .map((n) => ({ value: n, label: n })),
        ...((roleTitles as unknown[]).some(
          (v) => v === "" || v === null || v === undefined
        )
          ? [{ value: "", label: "(Blanks)" }]
          : []),
      ],
      tierCol: (tierValues as string[])
        .filter(Boolean)
        .sort()
        .map((t) => ({ value: t, label: t })),
      level: (levelValues as number[])
        .filter((n) => typeof n === "number")
        .sort((a, b) => a - b)
        .map((n) => ({ value: String(n), label: `L${n}` })),
      reportingTo: [
        ...(managerIds as unknown[])
          .filter(Boolean)
          .map((m) => String(m))
          .map((id) => ({
            value: id,
            label: nodeById.get(id)?.name ?? id,
          }))
          .sort((a, b) => a.label.localeCompare(b.label)),
        ...((managerIds as unknown[]).some((v) => !v)
          ? [{ value: "", label: "(Blanks)" }]
          : []),
      ],
      orgUnit: [
        ...(orgUnitNames as (string | null)[])
          .filter((n): n is string => Boolean(n))
          .sort((a, b) => a.localeCompare(b))
          .map((n) => ({ value: n, label: n })),
        ...((orgUnitNames as unknown[]).some(
          (v) => v === "" || v === null || v === undefined
        )
          ? [{ value: "", label: "(Blanks)" }]
          : []),
      ],
      status: (statusValues as boolean[])
        .sort((a, b) => Number(b) - Number(a))
        .map((active) => ({
          value: active ? "active" : "suspended",
          label: active ? "ACTIVE" : "SUSPENDED",
        })),
    },
    tree: buildHierarchyTree(treeNodes, guard.user.hierarchyLevel, guard.user.id),
    options: {
      reportingManagers: reportingManagers.map((m) => ({
        _id: String(m._id),
        name: m.name,
        email: m.email,
        tier: m.tier,
        hierarchyLevel: m.hierarchyLevel,
        roleTitle: m.roleTitle,
        department: m.department ?? "",
        orgUnitName: m.orgUnitName ?? "",
      })),
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Member",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();

  if (body?.kind === "bulk_import") {
    return bulkImportMembers(body, guard.user);
  }

  const parsed = CreateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }

  const targetLevel = tierToLevel(parsed.data.tier);
  const check = canActorManageMember(guard.user.hierarchyLevel, targetLevel);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const existingEmail = await User.findOne({ email: normalizedEmail });
  if (existingEmail) {
    return NextResponse.json({ error: "Email already exists" }, { status: 409 });
  }

  const employeeId =
    parsed.data.employeeId?.trim().toUpperCase() ||
    `EMP-${Math.floor(100000 + Math.random() * 900000)}`;
  const existingEmpId = await User.findOne({
    tenantId: guard.user.tenantId,
    employeeId,
  });
  if (existingEmpId) {
    return NextResponse.json(
      { error: `Employee ID ${employeeId} already exists` },
      { status: 409 }
    );
  }

  // Strict 1-step reporting chain: L5 -> L4, L6 -> L5, L7 -> L6
  const requiredManagerLevel = targetLevel - 1;
  if (!parsed.data.reportingTo) {
    const mgrLabel =
      requiredManagerLevel === 4
        ? "Department Head (L4)"
        : requiredManagerLevel === 5
          ? "Manager (L5)"
          : "Team Lead (L6)";
    return NextResponse.json(
      {
        error: `Reporting To is required: ${parsed.data.tier} (L${targetLevel}) must report to a ${mgrLabel}`,
      },
      { status: 400 }
    );
  }

  const managerDoc = await User.findOne({
    _id: parsed.data.reportingTo,
    tenantId: guard.user.tenantId,
    hierarchyLevel: requiredManagerLevel,
    isActive: true,
  })
    .select("_id department orgUnitId orgUnitName hierarchyLevel")
    .lean();

  if (!managerDoc) {
    const mgrLabel =
      requiredManagerLevel === 4
        ? "Department Head (L4)"
        : requiredManagerLevel === 5
          ? "Manager (L5)"
          : "Team Lead (L6)";
    return NextResponse.json(
      {
        error: `Strict hierarchy violation: ${parsed.data.tier} (L${targetLevel}) must report to an active ${mgrLabel}`,
      },
      { status: 400 }
    );
  }

  const resolvedDept = (managerDoc?.department ?? guard.user.department) as DepartmentCode;
  const resolvedOrgUnitId = managerDoc?.orgUnitId ?? guard.user.orgUnitId ?? null;
  const resolvedOrgUnitName = managerDoc?.orgUnitName ?? guard.user.orgUnitName ?? "";
  const resolvedCompanyId =
    managerDoc?.companyId
      ? String(managerDoc.companyId)
      : guard.user.companyId ?? null;
  const resolvedCompanyName =
    (managerDoc as { companyName?: string } | null)?.companyName ??
    guard.user.companyName ??
    "";
  const resolvedManagerId = managerDoc ? managerDoc._id : guard.user.id;

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await User.create({
    tenantId: guard.user.tenantId,
    employeeId,
    name: parsed.data.name.trim(),
    email: normalizedEmail,
    mobile: parsed.data.mobile ?? "",
    passwordHash,
    passwordEncrypted: encryptSecret(parsed.data.password),
    roleCode: (parsed.data.roleCode ?? defaultRoleCode(parsed.data.tier)).toUpperCase().trim(),
    roleTitle: parsed.data.roleTitle.trim(),
    department: resolvedDept,
    tier: parsed.data.tier,
    hierarchyLevel: targetLevel,
    orgUnitId: resolvedOrgUnitId,
    orgUnitName: resolvedOrgUnitName,
    companyId: resolvedCompanyId,
    companyName: resolvedCompanyName,
    teamName: parsed.data.teamName ?? "",
    managerId: resolvedManagerId,
    mustChangePassword: true,
    allowedModules: getModulesForMemberTier(parsed.data.tier, resolvedDept),
    createdBy: guard.user.id,
    isActive: true,
  });

  await AuditEvent.create({
    tenantId: guard.user.tenantId,
    actorId: guard.user.id,
    actorEmail: guard.user.email,
    action: "create",
    resourceType: "Member",
    resourceId: String(created._id),
    decision: "ALLOW",
    reason: `Provisioned ${parsed.data.tier} (L${targetLevel}) ${employeeId}`,
    correlationId: guard.correlationId,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Member",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel >= 6) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Team Lead and Staff cannot edit member accounts" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = PatchMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
      { status: 400 }
    );
  }

  if (parsed.data.id === guard.user.id && (parsed.data.tier || parsed.data.reportingTo !== undefined)) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Users cannot change their own hierarchy tier or reporting manager" },
      { status: 403 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const existing = await User.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [5, 6, 7] },
  });
  if (!existing) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const nextTier = (parsed.data.tier ?? existing.tier) as MemberTier;
  const nextLevel = tierToLevel(nextTier);
  const check = canActorManageMember(guard.user.hierarchyLevel, nextLevel);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name) updates.name = parsed.data.name.trim();
  if (parsed.data.email) updates.email = parsed.data.email.toLowerCase().trim();
  if (parsed.data.mobile !== undefined) updates.mobile = parsed.data.mobile.trim();
  if (parsed.data.tier) {
    updates.tier = parsed.data.tier;
    updates.hierarchyLevel = nextLevel;
  }
  if (parsed.data.roleCode) updates.roleCode = parsed.data.roleCode.toUpperCase().trim();
  if (parsed.data.roleTitle) updates.roleTitle = parsed.data.roleTitle.trim();
  if (parsed.data.teamName !== undefined) updates.teamName = parsed.data.teamName.trim();
  if (typeof parsed.data.isActive === "boolean") updates.isActive = parsed.data.isActive;
  if (parsed.data.newPassword) {
    updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    updates.passwordEncrypted = encryptSecret(parsed.data.newPassword);
    updates.mustChangePassword = true;
  }

  if (parsed.data.reportingTo) {
    const mgr = await User.findOne({
      _id: parsed.data.reportingTo,
      tenantId: guard.user.tenantId,
      hierarchyLevel: nextLevel - 1,
    })
      .select("_id department orgUnitId orgUnitName companyId companyName")
      .lean();
    if (!mgr) {
      return NextResponse.json(
        {
          error: `Strict hierarchy violation: ${nextTier} (L${nextLevel}) must report to a Level ${nextLevel - 1} manager`,
        },
        { status: 400 }
      );
    }
    updates.managerId = mgr._id;
    updates.department = mgr.department;
    updates.orgUnitId = mgr.orgUnitId ?? null;
    updates.orgUnitName = mgr.orgUnitName ?? "";
    updates.companyId = mgr.companyId ?? null;
    updates.companyName = mgr.companyName ?? "";
  }

  const deptForModules = String(updates.department ?? existing.department);
  updates.allowedModules = getModulesForMemberTier(nextTier, deptForModules);

  const updated = await User.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).select("-passwordHash");

  await AuditEvent.create({
    tenantId: guard.user.tenantId,
    actorId: guard.user.id,
    actorEmail: guard.user.email,
    action: "update",
    resourceType: "Member",
    resourceId: String(parsed.data.id),
    decision: "ALLOW",
    reason: `Updated ${nextTier} member profile`,
    correlationId: guard.correlationId,
  });

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Member",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel >= 6) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Team Lead and Staff cannot delete member accounts" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Member id required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const target = await User.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [5, 6, 7] },
  });
  if (!target) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const check = canActorManageMember(guard.user.hierarchyLevel, target.hierarchyLevel);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  await User.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  await AuditEvent.create({
    tenantId: guard.user.tenantId,
    actorId: guard.user.id,
    actorEmail: guard.user.email,
    action: "delete",
    resourceType: "Member",
    resourceId: id,
    decision: "ALLOW",
    reason: `Deleted ${target.tier} (${target.email})`,
    correlationId: guard.correlationId,
  });

  return NextResponse.json({ success: true });
}

const BULK_IMPORT_MAX_ROWS = 200;

const BulkImportMemberRowSchema = z.object({
  name: z.string().min(2).trim(),
  email: z.string().email(),
  password: z.string().min(6),
  mobile: z.string().trim().optional().default(""),
  employeeId: z.string().trim().optional(),
  tier: z.enum(MEMBER_TIERS).default("MANAGER"),
  roleTitle: z.string().min(2).optional(),
  roleCode: z.string().min(2).optional(),
  reportingToEmail: z.string().trim().optional(),
});

const BulkImportMembersSchema = z.object({
  kind: z.literal("bulk_import"),
  defaultTier: z.enum(MEMBER_TIERS).optional(),
  rows: z
    .array(z.unknown())
    .min(1, "No rows to import")
    .max(BULK_IMPORT_MAX_ROWS, `At most ${BULK_IMPORT_MAX_ROWS} rows per import`),
});

type BulkMemberRowResult = {
  row: number;
  email: string;
  status: "created" | "skipped" | "failed";
  reason?: string;
};

async function bulkImportMembers(
  body: unknown,
  actor: {
    id: string;
    tenantId: string;
    hierarchyLevel: number;
    department: string;
    orgUnitId?: string;
    orgUnitName?: string;
    companyId?: string;
    companyName?: string;
  }
) {
  const parsed = BulkImportMembersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid import payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const potentialManagers = await User.find({
    tenantId: actor.tenantId,
    hierarchyLevel: { $in: [4, 5, 6] },
    isActive: true,
  })
    .select("_id name email hierarchyLevel department orgUnitId orgUnitName companyId companyName")
    .lean();

  const managerByEmail = new Map(
    potentialManagers.map((m) => [m.email.toLowerCase(), m])
  );

  const results: BulkMemberRowResult[] = [];
  const valid: { row: number; data: z.infer<typeof BulkImportMemberRowSchema> }[] = [];
  const seen = new Set<string>();

  parsed.data.rows.forEach((raw, i) => {
    const row = i + 1;
    const rawEmail =
      raw && typeof raw === "object" && "email" in raw ? String(raw.email ?? "") : "";
    const withDefaultTier =
      raw && typeof raw === "object" && parsed.data.defaultTier && !("tier" in raw)
        ? { ...(raw as Record<string, unknown>), tier: parsed.data.defaultTier }
        : raw;
    const rowParsed = BulkImportMemberRowSchema.safeParse(withDefaultTier);
    if (!rowParsed.success) {
      const issue = rowParsed.error.issues[0];
      results.push({
        row,
        email: rawEmail,
        status: "failed",
        reason: issue ? `${issue.path.join(".") || "row"}: ${issue.message}` : "Invalid row",
      });
      return;
    }
    const email = rowParsed.data.email.toLowerCase().trim();
    if (seen.has(email)) {
      results.push({ row, email, status: "skipped", reason: "Duplicate email in file" });
      return;
    }
    seen.add(email);
    valid.push({ row, data: { ...rowParsed.data, email } });
  });

  const existingUsers = await User.find({
    email: { $in: valid.map((v) => v.data.email) },
  })
    .select("email")
    .lean();
  const existingEmails = new Set(existingUsers.map((u) => u.email));

  for (const { row, data } of valid) {
    if (existingEmails.has(data.email)) {
      results.push({
        row,
        email: data.email,
        status: "skipped",
        reason: "An account with this email already exists",
      });
      continue;
    }

    const targetLevel = tierToLevel(data.tier);
    const check = canActorManageMember(actor.hierarchyLevel, targetLevel);
    if (!check.ok) {
      results.push({ row, email: data.email, status: "failed", reason: check.reason });
      continue;
    }

    const requiredManagerLevel = targetLevel - 1;
    let managerDoc = data.reportingToEmail
      ? managerByEmail.get(data.reportingToEmail.toLowerCase())
      : undefined;

    if (managerDoc && managerDoc.hierarchyLevel !== requiredManagerLevel) {
      results.push({
        row,
        email: data.email,
        status: "failed",
        reason: `${data.tier} (L${targetLevel}) must report to a Level ${requiredManagerLevel} manager`,
      });
      continue;
    }

    if (!managerDoc) {
      if (actor.hierarchyLevel === requiredManagerLevel) {
        managerDoc = potentialManagers.find((m) => String(m._id) === actor.id);
      } else {
        const candidates = potentialManagers.filter(
          (m) => m.hierarchyLevel === requiredManagerLevel
        );
        if (candidates.length === 1) {
          managerDoc = candidates[0];
        }
      }
    }

    if (!managerDoc) {
      results.push({
        row,
        email: data.email,
        status: "failed",
        reason: `Reporting manager (Level ${requiredManagerLevel}) not found — provide reportingToEmail`,
      });
      continue;
    }

    const employeeId =
      data.employeeId?.trim().toUpperCase() ||
      `EMP-${String(Math.floor(100000 + Math.random() * 900000))}`;
    const roleTitle =
      data.roleTitle?.trim() ||
      (data.tier === "MANAGER"
        ? "Manager"
        : data.tier === "TEAM_LEAD"
          ? "Team Lead"
          : "Staff");
    const roleCode = (data.roleCode ?? defaultRoleCode(data.tier)).toUpperCase().trim();
    const resolvedDept = (managerDoc.department || actor.department) as DepartmentCode;

    try {
      await User.create({
        tenantId: actor.tenantId,
        employeeId,
        name: data.name.trim(),
        email: data.email,
        mobile: data.mobile ?? "",
        passwordHash: await bcrypt.hash(data.password, 10),
        passwordEncrypted: encryptSecret(data.password),
        roleCode,
        roleTitle,
        department: resolvedDept,
        tier: data.tier,
        hierarchyLevel: targetLevel,
        orgUnitId: managerDoc.orgUnitId ?? actor.orgUnitId ?? null,
        orgUnitName: managerDoc.orgUnitName ?? actor.orgUnitName ?? "",
        companyId: managerDoc.companyId ? String(managerDoc.companyId) : actor.companyId ?? null,
        companyName: managerDoc.companyName ?? actor.companyName ?? "",
        managerId: managerDoc._id,
        mustChangePassword: true,
        allowedModules: getModulesForMemberTier(data.tier, resolvedDept),
        createdBy: actor.id,
        isActive: true,
      });
      results.push({ row, email: data.email, status: "created" });
    } catch (err) {
      results.push({
        row,
        email: data.email,
        status: "failed",
        reason: err instanceof Error ? err.message : "Failed to create",
      });
    }
  }

  results.sort((a, b) => a.row - b.row);
  const count = (s: BulkMemberRowResult["status"]) =>
    results.filter((r) => r.status === s).length;

  return NextResponse.json({
    data: {
      created: count("created"),
      skipped: count("skipped"),
      failed: count("failed"),
      results,
    },
  });
}
