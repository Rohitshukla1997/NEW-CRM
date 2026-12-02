import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { guardApiRoute } from "@/lib/auth/policy";
import type { DepartmentCode } from "@/types/auth.types";

const ADMIN_DEPARTMENTS = [
  "GOVERNANCE",
  "EXECUTIVE",
  "SALES",
  "MARKETING",
  "ENGINEERING",
  "OPERATIONS",
  "FINANCE",
  "HR_ADMIN",
  "SUPPLY_CHAIN",
  "LEGAL_SECURITY",
  "CUSTOMER_COMMERCE",
] as const;

const CreateAdminSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  tier: z.enum(["CEO", "CSUITE", "DEPARTMENT_HEAD"]),
  roleCode: z.string().min(2),
  roleTitle: z.string().min(2),
  department: z.string().min(2).transform((v) => v.toUpperCase().trim()),
  orgUnitId: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  directorId: z.string().optional().nullable(),
});

const PatchAdminSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  tier: z.enum(["CEO", "CSUITE", "DEPARTMENT_HEAD"]).optional(),
  roleCode: z.string().min(2).optional(),
  roleTitle: z.string().min(2).optional(),
  department: z.string().min(2).transform((v) => v.toUpperCase().trim()).optional(),
  orgUnitId: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  directorId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).optional(),
});

function tierToLevel(tier: "CEO" | "CSUITE" | "DEPARTMENT_HEAD"): number {
  if (tier === "CEO") return 2;
  if (tier === "CSUITE") return 3;
  return 4;
}

function getModulesForTier(
  tier: "CEO" | "CSUITE" | "DEPARTMENT_HEAD",
  dept: DepartmentCode
): string[] {
  if (tier === "CEO") {
    return [
      "overview", "admin_setup", "members", "org", "users", "policies", "audit",
      "leads", "deals", "tasks", "orders", "billing", "support",
      "hr", "procurement", "finance", "telemetry", "engineering",
      "legal", "portal", "contacts", "reports", "settings",
    ];
  }
  const base = ["overview", "members", "users", "reports"];
  if (tier === "CSUITE") base.push("admin_setup");
  if (dept === "SALES" || dept === "MARKETING") base.push("leads", "deals", "contacts", "tasks", "orders");
  if (dept === "OPERATIONS" || dept === "SUPPLY_CHAIN") base.push("tasks", "orders", "support", "procurement", "telemetry");
  if (dept === "ENGINEERING") base.push("engineering", "tasks", "settings");
  if (dept === "FINANCE") base.push("billing", "procurement", "finance", "deals");
  if (dept === "HR_ADMIN") base.push("hr", "settings");
  if (dept === "LEGAL_SECURITY") base.push("legal", "audit", "policies");
  return Array.from(new Set(base));
}

function canActorManageTarget(
  actor: { hierarchyLevel: number; department: string },
  targetLevel: number,
  targetDept: string
): { ok: boolean; reason?: string } {
  // Only L0 (SuperAdmin), L1 (Director), L2 (CEO), L3 (C-Suite) can use Admin Setup
  if (actor.hierarchyLevel > 3) {
    return { ok: false, reason: "Only SuperAdmin, Director, CEO, or C-Suite can access Admin Setup" };
  }
  // Must be strictly below actor's own level
  if (targetLevel <= actor.hierarchyLevel) {
    return {
      ok: false,
      reason: `Hierarchy violation: Level ${actor.hierarchyLevel} cannot manage Level ${targetLevel}`,
    };
  }
  // L3 C-Suite can only create/manage L4 inside their own department
  if (actor.hierarchyLevel === 3 && targetDept !== actor.department) {
    return {
      ok: false,
      reason: `Department scope violation: ${actor.department} C-Suite can only manage ${actor.department} L4 roles`,
    };
  }
  return { ok: true };
}

interface BranchUserNode {
  _id: unknown;
  name: string;
  roleCode: string;
  department: string;
  hierarchyLevel: number;
  managerId?: unknown;
}

function findDirectorAncestor(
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

function resolveManagerInDirectorBranch(
  directorId: string,
  targetLevel: number,
  targetDept: string,
  branchNodes: BranchUserNode[]
): string {
  if (targetLevel <= 2) return directorId;

  const nodeMap = new Map(branchNodes.map((n) => [String(n._id), n]));
  const inBranch = branchNodes.filter((n) => {
    const anc = findDirectorAncestor(n.managerId, nodeMap);
    return anc?.directorId === directorId;
  });

  if (targetLevel === 3) {
    const ceo = inBranch.find((n) => n.hierarchyLevel === 2);
    return ceo ? String(ceo._id) : directorId;
  }

  // targetLevel === 4: prefer L3 in same department, then any L3, then L2, else L1 Director
  const sameDeptL3 = inBranch.find(
    (n) => n.hierarchyLevel === 3 && n.department === targetDept
  );
  if (sameDeptL3) return String(sameDeptL3._id);

  const anyL3 = inBranch.find((n) => n.hierarchyLevel === 3);
  if (anyL3) return String(anyL3._id);

  const ceo = inBranch.find((n) => n.hierarchyLevel === 2);
  return ceo ? String(ceo._id) : directorId;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AdminSetup",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 3) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Only SuperAdmin, Director, CEO, or C-Suite can access Admin Setup" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const sort = searchParams.get("sort") ?? "hierarchyLevel";
  const order = searchParams.get("order") === "desc" ? -1 : 1;

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const optionType = searchParams.get("optionType");
  if (optionType === "directors") {
    const optPage = Math.max(1, Number(searchParams.get("optionPage") ?? 1));
    const optLimit = Math.min(50, Math.max(1, Number(searchParams.get("optionLimit") ?? 10)));
    const optSearch = (searchParams.get("optionSearch") ?? "").trim();

    const dirFilter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      hierarchyLevel: 1,
      isActive: true,
    };
    if (optSearch) {
      dirFilter.$or = [
        { name: { $regex: optSearch, $options: "i" } },
        { email: { $regex: optSearch, $options: "i" } },
        { roleCode: { $regex: optSearch, $options: "i" } },
      ];
    }
    const [items, total] = await Promise.all([
      User.find(dirFilter)
        .select("_id name email roleCode roleTitle department")
        .sort({ name: 1 })
        .skip((optPage - 1) * optLimit)
        .limit(optLimit)
        .lean(),
      User.countDocuments(dirFilter),
    ]);
    return NextResponse.json({
      data: items,
      pagination: {
        page: optPage,
        totalPages: Math.max(1, Math.ceil(total / optLimit)),
        total,
      },
    });
  }

  if (optionType === "orgUnits") {
    const optPage = Math.max(1, Number(searchParams.get("optionPage") ?? 1));
    const optLimit = Math.min(50, Math.max(1, Number(searchParams.get("optionLimit") ?? 10)));
    const optSearch = (searchParams.get("optionSearch") ?? "").trim();
    const scope = searchParams.get("scope") ?? "department";
    const filterOrgName = (searchParams.get("organizationName") ?? "").trim();

    if (scope === "organization") {
      const matchStage: Record<string, unknown> = {
        tenantId: new Types.ObjectId(guard.user.tenantId),
        isActive: true,
      };
      if (optSearch) {
        matchStage.organizationName = { $regex: optSearch, $options: "i" };
      }

      const [agg] = await OrgUnit.aggregate([
        { $match: matchStage },
        { $sort: { name: 1 } },
        {
          $group: {
            _id: "$organizationName",
            unitId: { $first: "$_id" },
          },
        },
        {
          $project: {
            _id: { $toString: "$unitId" },
            organizationName: { $ifNull: ["$_id", "General Organization"] },
            name: { $ifNull: ["$_id", "General Organization"] },
          },
        },
        { $sort: { name: 1 } },
        {
          $facet: {
            data: [{ $skip: (optPage - 1) * optLimit }, { $limit: optLimit }],
            meta: [{ $count: "total" }],
          },
        },
      ]);

      const items = agg?.data ?? [];
      const total = agg?.meta?.[0]?.total ?? 0;
      return NextResponse.json({
        data: items,
        pagination: {
          page: optPage,
          totalPages: Math.max(1, Math.ceil(total / optLimit)),
          total,
        },
      });
    }

    const unitFilter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      isActive: true,
    };
    // If an L3 C-Suite user is creating/viewing L4 departments, scope to their Organization
    if (guard.user.hierarchyLevel === 3 && guard.user.orgUnitName) {
      unitFilter.organizationName = guard.user.orgUnitName;
    } else if (filterOrgName) {
      unitFilter.organizationName = filterOrgName;
    }
    if (optSearch) {
      unitFilter.$or = [
        { name: { $regex: optSearch, $options: "i" } },
        { organizationName: { $regex: optSearch, $options: "i" } },
      ];
    }
    const [items, total] = await Promise.all([
      OrgUnit.find(unitFilter)
        .sort({ organizationName: 1, name: 1 })
        .skip((optPage - 1) * optLimit)
        .limit(optLimit)
        .lean(),
      OrgUnit.countDocuments(unitFilter),
    ]);
    return NextResponse.json({
      data: items,
      pagination: {
        page: optPage,
        totalPages: Math.max(1, Math.ceil(total / optLimit)),
        total,
      },
    });
  }

  if (optionType === "departments") {
    const optPage = Math.max(1, Number(searchParams.get("optionPage") ?? 1));
    const optLimit = Math.min(50, Math.max(1, Number(searchParams.get("optionLimit") ?? 10)));
    const optSearch = (searchParams.get("optionSearch") ?? "").trim().toLowerCase();

    const customDepts = await OrgUnit.find({
      tenantId: guard.user.tenantId,
      isActive: true,
    })
      .select("_id name")
      .sort({ name: 1 })
      .lean();

    const deptMap = new Map<string, { _id: string; code: string; name: string }>();
    for (const code of ADMIN_DEPARTMENTS) {
      deptMap.set(code, { _id: code, code, name: code });
    }
    for (const d of customDepts) {
      const code = d.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20);
      if (code) {
        deptMap.set(code, { _id: String(d._id), code, name: d.name });
      }
    }

    const allDepts = Array.from(deptMap.values()).filter(
      (d) =>
        !optSearch ||
        d.code.toLowerCase().includes(optSearch) ||
        d.name.toLowerCase().includes(optSearch)
    );
    const total = allDepts.length;
    const paged = allDepts.slice((optPage - 1) * optLimit, optPage * optLimit);

    return NextResponse.json({
      data: paged,
      pagination: {
        page: optPage,
        totalPages: Math.max(1, Math.ceil(total / optLimit)),
        total,
      },
    });
  }

  const filter: Record<string, unknown> = {
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [2, 3, 4] },
  };

  // L3 C-Suite only sees L4 inside their own department
  if (guard.user.hierarchyLevel === 3) {
    filter.hierarchyLevel = 4;
    filter.department = guard.user.department;
  }

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { roleCode: { $regex: search, $options: "i" } },
      { roleTitle: { $regex: search, $options: "i" } },
      { department: { $regex: search, $options: "i" } },
      { orgUnitName: { $regex: search, $options: "i" } },
    ];
  }

  const allowedSort = new Set(["name", "email", "roleCode", "department", "hierarchyLevel", "createdAt"]);
  const sortField = allowedSort.has(sort) ? sort : "hierarchyLevel";

  const [rows, total, orgUnits, allHierarchyNodes] = await Promise.all([
    User.find(filter)
      .select("-passwordHash")
      .sort({ [sortField]: order, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    OrgUnit.find({ tenantId: guard.user.tenantId, isActive: true })
      .sort({ name: 1 })
      .lean(),
    User.find({
      tenantId: guard.user.tenantId,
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
  const enrichedRows = rows.map((row) => {
    const anc = findDirectorAncestor(row.managerId, nodeMap);
    return {
      ...row,
      directorId: anc?.directorId ?? "",
      directorName: anc?.directorName ?? "",
    };
  });

  return NextResponse.json({
    data: enrichedRows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    options: {
      orgUnits,
      directors,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AdminSetup",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }

  const targetLevel = tierToLevel(parsed.data.tier);
  const check = canActorManageTarget(guard.user, targetLevel, parsed.data.department);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  // Require Org Structure unit when creating CSUITE (L3) or DEPARTMENT_HEAD (L4)
  if ((parsed.data.tier === "CSUITE" || parsed.data.tier === "DEPARTMENT_HEAD") && !parsed.data.orgUnitId) {
    return NextResponse.json(
      { error: "Department / Org Structure selection is required for C-Suite and Department Head roles" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return NextResponse.json({ error: "Email already exists" }, { status: 409 });
  }

  let orgUnitName = "";
  let resolvedDepartment = parsed.data.department;
  if (parsed.data.orgUnitId) {
    const unit = await OrgUnit.findOne({
      _id: parsed.data.orgUnitId,
      tenantId: guard.user.tenantId,
    }).lean();
    if (!unit) {
      return NextResponse.json({ error: "Selected OrgUnit not found" }, { status: 400 });
    }
    if (parsed.data.tier === "CSUITE") {
      orgUnitName = unit.organizationName || unit.name;
      resolvedDepartment = orgUnitName.toUpperCase().trim();
    } else {
      orgUnitName = unit.organizationName
        ? `${unit.name} — ${unit.organizationName}`
        : unit.name;
      resolvedDepartment = unit.name.toUpperCase().trim();
    }
  }

  let resolvedManagerId: string | null = parsed.data.managerId || null;
  if (!resolvedManagerId) {
    if (guard.user.hierarchyLevel >= 1) {
      resolvedManagerId = guard.user.id;
    } else if (parsed.data.directorId) {
      const director = await User.findOne({
        _id: parsed.data.directorId,
        tenantId: guard.user.tenantId,
        hierarchyLevel: 1,
        isActive: true,
      })
        .select("_id")
        .lean();
      if (!director) {
        return NextResponse.json({ error: "Selected Director (L1) not found" }, { status: 400 });
      }
      const branchNodes = await User.find({
        tenantId: guard.user.tenantId,
        hierarchyLevel: { $in: [1, 2, 3] },
        isActive: true,
      })
        .select("_id name roleCode department hierarchyLevel managerId")
        .lean();
      resolvedManagerId = resolveManagerInDirectorBranch(
        String(director._id),
        targetLevel,
        parsed.data.department,
        branchNodes as BranchUserNode[]
      );
    } else {
      // SuperAdmin without explicit directorId: require Director selection if any L1 exists
      const existingDirector = await User.findOne({
        tenantId: guard.user.tenantId,
        hierarchyLevel: 1,
        isActive: true,
      })
        .select("_id")
        .lean();
      if (existingDirector) {
        return NextResponse.json(
          { error: "Please select a Director (L1) first" },
          { status: 400 }
        );
      }
      resolvedManagerId = guard.user.id;
    }
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await User.create({
    tenantId: guard.user.tenantId,
    name: parsed.data.name.trim(),
    email: normalizedEmail,
    passwordHash,
    roleCode: parsed.data.roleCode.toUpperCase().trim(),
    roleTitle: parsed.data.roleTitle.trim(),
    department: resolvedDepartment as DepartmentCode,
    tier: parsed.data.tier,
    hierarchyLevel: targetLevel,
    orgUnitId: parsed.data.orgUnitId || null,
    orgUnitName,
    managerId: resolvedManagerId,
    allowedModules: getModulesForTier(parsed.data.tier, resolvedDepartment as DepartmentCode),
    createdBy: guard.user.id,
    isActive: true,
  });

  return NextResponse.json(
    {
      data: {
        _id: String(created._id),
        name: created.name,
        email: created.email,
        roleCode: created.roleCode,
        roleTitle: created.roleTitle,
        department: created.department,
        hierarchyLevel: created.hierarchyLevel,
        orgUnitName: created.orgUnitName,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AdminSetup",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const existing = await User.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [2, 3, 4] },
  });
  if (!existing) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const nextTier = (parsed.data.tier ?? existing.tier) as "CEO" | "CSUITE" | "DEPARTMENT_HEAD";
  const nextLevel = tierToLevel(nextTier);
  const nextDept = (parsed.data.department ?? existing.department) as DepartmentCode;

  const check = canActorManageTarget(guard.user, nextLevel, nextDept);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name) updates.name = parsed.data.name.trim();
  if (parsed.data.email) updates.email = parsed.data.email.toLowerCase().trim();
  if (parsed.data.tier) {
    updates.tier = parsed.data.tier;
    updates.hierarchyLevel = nextLevel;
  }
  if (parsed.data.roleCode) updates.roleCode = parsed.data.roleCode.toUpperCase().trim();
  if (parsed.data.roleTitle) updates.roleTitle = parsed.data.roleTitle.trim();
  if (parsed.data.department) updates.department = parsed.data.department;
  if (typeof parsed.data.isActive === "boolean") updates.isActive = parsed.data.isActive;
  if (parsed.data.managerId !== undefined) updates.managerId = parsed.data.managerId || null;
  if (guard.user.hierarchyLevel === 0 && parsed.data.directorId) {
    const director = await User.findOne({
      _id: parsed.data.directorId,
      tenantId: guard.user.tenantId,
      hierarchyLevel: 1,
      isActive: true,
    })
      .select("_id")
      .lean();
    if (!director) {
      return NextResponse.json({ error: "Selected Director (L1) not found" }, { status: 400 });
    }
    const branchNodes = await User.find({
      tenantId: guard.user.tenantId,
      hierarchyLevel: { $in: [1, 2, 3] },
      isActive: true,
    })
      .select("_id name roleCode department hierarchyLevel managerId")
      .lean();
    updates.managerId = resolveManagerInDirectorBranch(
      String(director._id),
      nextLevel,
      nextDept,
      branchNodes as BranchUserNode[]
    );
  }
  if (parsed.data.newPassword) {
    updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  }
  if (parsed.data.orgUnitId !== undefined) {
    if (parsed.data.orgUnitId) {
      const unit = await OrgUnit.findOne({
        _id: parsed.data.orgUnitId,
        tenantId: guard.user.tenantId,
      }).lean();
      if (!unit) {
        return NextResponse.json({ error: "Selected OrgUnit not found" }, { status: 400 });
      }
      updates.orgUnitId = unit._id;
      if (nextTier === "CSUITE") {
        updates.orgUnitName = unit.organizationName || unit.name;
        updates.department = String(updates.orgUnitName).toUpperCase().trim();
      } else {
        updates.orgUnitName = unit.organizationName
          ? `${unit.name} — ${unit.organizationName}`
          : unit.name;
        updates.department = unit.name.toUpperCase().trim();
      }
    } else {
      updates.orgUnitId = null;
      updates.orgUnitName = "";
    }
  }
  updates.allowedModules = getModulesForTier(nextTier, nextDept);

  const updated = await User.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).select("-passwordHash");

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AdminSetup",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const existing = await User.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
    hierarchyLevel: { $in: [2, 3, 4] },
  });
  if (!existing) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const check = canActorManageTarget(guard.user, existing.hierarchyLevel, existing.department);
  if (!check.ok) {
    return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
  }

  await User.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true, deletedId: id });
}
