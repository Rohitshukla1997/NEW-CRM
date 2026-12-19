import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getCompanyModel } from "@/models/Company";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  findDirectorAncestor,
  listAdminProfiles,
  type BranchUserNode,
} from "@/lib/admin-setup/list";
import { decryptSecret, encryptSecret } from "@/lib/crm/pipeline-scope";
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
  companyId: z.string().optional().nullable(),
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
  companyId: z.string().optional().nullable(),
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

  // Single-credential reveal: ?revealId=<userId>. Same authority as resetting it.
  const revealId = searchParams.get("revealId");
  if (revealId) {
    if (!Types.ObjectId.isValid(revealId)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }
    const revealConn = await getCoreConnection();
    const target = await getUserModel(revealConn)
      .findOne({
        _id: revealId,
        tenantId: guard.user.tenantId,
        hierarchyLevel: { $in: [2, 3, 4] },
      })
      .select("+passwordEncrypted email hierarchyLevel department")
      .lean();
    if (!target) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    const check = canActorManageTarget(guard.user, target.hierarchyLevel, target.department);
    if (!check.ok) {
      return NextResponse.json({ error: "Forbidden", reason: check.reason }, { status: 403 });
    }
    const password = decryptSecret(target.passwordEncrypted ?? "");
    return NextResponse.json({
      data: { username: target.email, password: password || null },
    });
  }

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

  const result = await listAdminProfiles({
    actor: guard.user,
    all: searchParams.get("export") === "1",
    includePasswords:
      searchParams.get("export") === "1" &&
      searchParams.get("includePasswords") === "1",
    page: Number(searchParams.get("page") ?? 1),
    limit: Number(searchParams.get("limit") ?? 10),
    search: searchParams.get("search") ?? "",
    sort: searchParams.get("sort") ?? undefined,
    order: searchParams.get("order") === "desc" ? "desc" : "asc",
    // Repeated params, e.g. ?department=SALES&department=FINANCE ("" = blanks).
    filters: {
      role: searchParams.getAll("role"),
      department: searchParams.getAll("department"),
      orgUnit: searchParams.getAll("orgUnit"),
      company: searchParams.getAll("company"),
      director: searchParams.getAll("director"),
      status: searchParams
        .getAll("status")
        .filter((v): v is "active" | "suspended" => v === "active" || v === "suspended"),
    },
  });

  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AdminSetup",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();

  if (body?.kind === "bulk_import") {
    return bulkImportAdmins(body, guard.user);
  }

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

  const Company = getCompanyModel(conn);
  let orgUnitName = "";
  let resolvedDepartment = parsed.data.department;
  let resolvedCompanyId: Types.ObjectId | null = null;
  let resolvedCompanyName = "";

  if (parsed.data.companyId) {
    const company = await Company.findOne({
      _id: parsed.data.companyId,
      tenantId: guard.user.tenantId,
    }).lean();
    if (!company) {
      return NextResponse.json({ error: "Selected company not found" }, { status: 400 });
    }
    resolvedCompanyId = company._id;
    resolvedCompanyName = company.name;
    if (!orgUnitName) orgUnitName = company.organizationName;
  }

  // Enforce L2/L3 company isolation
  if ((guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) && guard.user.companyId) {
    if (resolvedCompanyId && String(resolvedCompanyId) !== guard.user.companyId) {
      return NextResponse.json(
        { error: "Forbidden", reason: "You can only create profiles within your assigned company" },
        { status: 403 }
      );
    }
    const actorCompany = await Company.findOne({
      _id: guard.user.companyId,
      tenantId: guard.user.tenantId,
    }).lean();
    if (actorCompany) {
      resolvedCompanyId = actorCompany._id;
      resolvedCompanyName = actorCompany.name;
    }
  }

  // Enforce: a company can have at most ONE primary CEO (L2)
  if (parsed.data.tier === "CEO" && resolvedCompanyId) {
    const existingCeo = await User.findOne({
      tenantId: guard.user.tenantId,
      hierarchyLevel: 2,
      companyId: resolvedCompanyId,
      isActive: true,
    })
      .select("_id name")
      .lean();
    if (existingCeo) {
      return NextResponse.json(
        {
          error: `Company "${resolvedCompanyName}" already has a primary CEO (${existingCeo.name}). Edit or reassign the existing CEO first.`,
        },
        { status: 409 }
      );
    }
  }

  if (parsed.data.orgUnitId) {
    const unit = await OrgUnit.findOne({
      _id: parsed.data.orgUnitId,
      tenantId: guard.user.tenantId,
    }).lean();
    if (!unit) {
      return NextResponse.json({ error: "Selected OrgUnit not found" }, { status: 400 });
    }
    if (parsed.data.tier === "CEO" || parsed.data.tier === "CSUITE") {
      orgUnitName = unit.organizationName || unit.name;
      if (parsed.data.tier === "CSUITE") {
        resolvedDepartment = orgUnitName.toUpperCase().trim();
      }
    } else {
      orgUnitName = unit.organizationName
        ? `${unit.name} — ${unit.organizationName}`
        : unit.name;
      resolvedDepartment = unit.name.toUpperCase().trim();
      // Inherit company from the selected department, or link the department if unassigned
      if (unit.companyId) {
        resolvedCompanyId = unit.companyId;
        resolvedCompanyName = unit.companyName ?? "";
      } else if (resolvedCompanyId) {
        await OrgUnit.updateOne(
          { _id: unit._id, tenantId: guard.user.tenantId },
          { $set: { companyId: resolvedCompanyId, companyName: resolvedCompanyName } }
        );
      }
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
    passwordEncrypted: encryptSecret(parsed.data.password),
    roleCode: parsed.data.roleCode.toUpperCase().trim(),
    roleTitle: parsed.data.roleTitle.trim(),
    department: resolvedDepartment as DepartmentCode,
    tier: parsed.data.tier,
    hierarchyLevel: targetLevel,
    orgUnitId: parsed.data.orgUnitId || null,
    orgUnitName,
    companyId: resolvedCompanyId,
    companyName: resolvedCompanyName,
    managerId: resolvedManagerId,
    allowedModules: getModulesForTier(parsed.data.tier, resolvedDepartment as DepartmentCode),
    createdBy: guard.user.id,
    isActive: true,
  });

  // Sync Company.primaryCeoId when creating a company's primary CEO
  if (parsed.data.tier === "CEO" && resolvedCompanyId) {
    await Company.updateOne(
      { _id: resolvedCompanyId, tenantId: guard.user.tenantId },
      { $set: { primaryCeoId: created._id } }
    );
  }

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
        companyId: created.companyId ? String(created.companyId) : null,
        companyName: created.companyName ?? "",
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
    updates.passwordEncrypted = encryptSecret(parsed.data.newPassword);
  }
  const Company = getCompanyModel(conn);
  if (parsed.data.companyId !== undefined) {
    if (parsed.data.companyId) {
      const company = await Company.findOne({
        _id: parsed.data.companyId,
        tenantId: guard.user.tenantId,
      }).lean();
      if (!company) {
        return NextResponse.json({ error: "Selected company not found" }, { status: 400 });
      }
      if (nextTier === "CEO") {
        const conflictCeo = await User.findOne({
          _id: { $ne: existing._id },
          tenantId: guard.user.tenantId,
          hierarchyLevel: 2,
          companyId: company._id,
          isActive: true,
        })
          .select("_id name")
          .lean();
        if (conflictCeo) {
          return NextResponse.json(
            {
              error: `Company "${company.name}" already has a primary CEO (${conflictCeo.name}).`,
            },
            { status: 409 }
          );
        }
      }
      updates.companyId = company._id;
      updates.companyName = company.name;
    } else {
      updates.companyId = null;
      updates.companyName = "";
    }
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
      if (nextTier === "CEO" || nextTier === "CSUITE") {
        updates.orgUnitName = unit.organizationName || unit.name;
        if (nextTier === "CSUITE") {
          updates.department = String(updates.orgUnitName).toUpperCase().trim();
        }
      } else {
        updates.orgUnitName = unit.organizationName
          ? `${unit.name} — ${unit.organizationName}`
          : unit.name;
        updates.department = unit.name.toUpperCase().trim();
        if (parsed.data.companyId === undefined) {
          updates.companyId = unit.companyId ?? null;
          updates.companyName = unit.companyName ?? "";
        } else if (updates.companyId && !unit.companyId) {
          await OrgUnit.updateOne(
            { _id: unit._id, tenantId: guard.user.tenantId },
            {
              $set: {
                companyId: updates.companyId,
                companyName: String(updates.companyName ?? ""),
              },
            }
          );
        }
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

  // Keep Company.primaryCeoId synchronized on CEO updates/reassignments
  if (existing.companyId && String(existing.companyId) !== String(updated?.companyId ?? "")) {
    await Company.updateOne(
      { _id: existing.companyId, tenantId: guard.user.tenantId, primaryCeoId: existing._id },
      { $set: { primaryCeoId: null } }
    );
  }
  if (updated && nextTier === "CEO" && updated.companyId) {
    await Company.updateOne(
      { _id: updated.companyId, tenantId: guard.user.tenantId },
      { $set: { primaryCeoId: updated._id } }
    );
  }

  // Cascade companyId/companyName down to existing L5–L7 reporting descendants when an L4's company changes
  const prevCompanyStr = existing.companyId ? String(existing.companyId) : "";
  const nextCompanyStr = updated?.companyId ? String(updated.companyId) : "";
  if (updated && nextTier === "DEPARTMENT_HEAD" && prevCompanyStr !== nextCompanyStr) {
    const allSubordinates = await User.find({
      tenantId: guard.user.tenantId,
      hierarchyLevel: { $in: [5, 6, 7] },
    })
      .select("_id managerId")
      .lean();
    const childrenByManager = new Map<string, Types.ObjectId[]>();
    for (const sub of allSubordinates) {
      const mid = sub.managerId ? String(sub.managerId) : "";
      if (!mid) continue;
      const list = childrenByManager.get(mid) ?? [];
      list.push(sub._id);
      childrenByManager.set(mid, list);
    }
    const descendantIds: Types.ObjectId[] = [];
    const queue = [String(updated._id)];
    const visited = new Set(queue);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const childId of childrenByManager.get(curr) ?? []) {
        const cid = String(childId);
        if (visited.has(cid)) continue;
        visited.add(cid);
        descendantIds.push(childId);
        queue.push(cid);
      }
    }
    if (descendantIds.length > 0) {
      await User.updateMany(
        { _id: { $in: descendantIds }, tenantId: guard.user.tenantId },
        {
          $set: {
            companyId: updated.companyId ?? null,
            companyName: updated.companyName ?? "",
          },
        }
      );
    }
  }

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
  if (existing.companyId && existing.hierarchyLevel === 2) {
    const Company = getCompanyModel(conn);
    await Company.updateOne(
      { _id: existing.companyId, tenantId: guard.user.tenantId, primaryCeoId: existing._id },
      { $set: { primaryCeoId: null } }
    );
  }
  return NextResponse.json({ ok: true, deletedId: id });
}

const BULK_IMPORT_MAX_ROWS = 200;

const BulkImportRowSchema = z.object({
  name: z.string().min(2).trim(),
  email: z.string().email(),
  password: z.string().min(6),
  tier: z.enum(["CEO", "CSUITE", "DEPARTMENT_HEAD"]),
  roleCode: z.string().min(2).optional(),
  roleTitle: z.string().min(2).optional(),
  department: z.string().min(1).optional(),
  organizationName: z.string().trim().optional(),
  companyName: z.string().trim().optional(),
  directorEmail: z.string().trim().optional(),
});

const BulkImportAdminsSchema = z.object({
  kind: z.literal("bulk_import"),
  rows: z
    .array(z.unknown())
    .min(1, "No rows to import")
    .max(BULK_IMPORT_MAX_ROWS, `At most ${BULK_IMPORT_MAX_ROWS} rows per import`),
});

type BulkAdminRowResult = {
  row: number;
  email: string;
  status: "created" | "skipped" | "failed";
  reason?: string;
};

async function bulkImportAdmins(
  body: unknown,
  actor: {
    id: string;
    tenantId: string;
    hierarchyLevel: number;
    department: string;
    orgUnitName?: string;
    companyId?: string;
  }
) {
  const parsed = BulkImportAdminsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid import payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const Company = getCompanyModel(conn);

  const [orgUnits, companies, directors] = await Promise.all([
    OrgUnit.find({ tenantId: actor.tenantId, isActive: true }).lean(),
    Company.find({ tenantId: actor.tenantId, isActive: true }).lean(),
    User.find({ tenantId: actor.tenantId, hierarchyLevel: 1, isActive: true })
      .select("_id name email orgUnitName")
      .lean(),
  ]);

  const directorByEmail = new Map(
    directors.map((d) => [d.email.toLowerCase(), d])
  );
  const directorByOrg = new Map(
    directors
      .filter((d) => d.orgUnitName)
      .map((d) => [d.orgUnitName!.toLowerCase(), d])
  );

  const results: BulkAdminRowResult[] = [];
  const valid: { row: number; data: z.infer<typeof BulkImportRowSchema> }[] = [];
  const seen = new Set<string>();

  parsed.data.rows.forEach((raw, i) => {
    const row = i + 1;
    const rawEmail =
      raw && typeof raw === "object" && "email" in raw ? String(raw.email ?? "") : "";
    const rowParsed = BulkImportRowSchema.safeParse(raw);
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

  // Track CEOs assigned per company within this import batch too
  const existingCeos = await User.find({
    tenantId: actor.tenantId,
    hierarchyLevel: 2,
    companyId: { $ne: null },
    isActive: true,
  })
    .select("companyId name")
    .lean();
  const ceoTakenByCompany = new Map<string, string>(
    existingCeos.map((c) => [String(c.companyId), c.name])
  );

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
    const defaultRoleCode =
      data.tier === "CEO"
        ? "CEO"
        : data.tier === "CSUITE"
          ? "COO"
          : "DEPT_HEAD";
    const defaultRoleTitle =
      data.tier === "CEO"
        ? "Chief Executive Officer"
        : data.tier === "CSUITE"
          ? "Chief Operating Officer"
          : "Department Head";

    const roleCode = (data.roleCode?.trim() || defaultRoleCode).toUpperCase();
    const roleTitle = data.roleTitle?.trim() || defaultRoleTitle;
    const rawOrgName = data.organizationName?.trim() || actor.orgUnitName || "";
    const rawCompanyName = data.companyName?.trim() || "";
    let resolvedDept = (data.department?.trim() || (data.tier === "CEO" ? "GOVERNANCE" : "OPERATIONS")).toUpperCase();

    const check = canActorManageTarget(actor, targetLevel, resolvedDept);
    if (!check.ok) {
      results.push({ row, email: data.email, status: "failed", reason: check.reason });
      continue;
    }

    // Resolve Company (optional)
    let resolvedCompanyId: Types.ObjectId | null = null;
    let resolvedCompanyName = "";
    if (rawCompanyName) {
      const matchedCompany = companies.find(
        (c) =>
          c.name.toLowerCase() === rawCompanyName.toLowerCase() &&
          (!rawOrgName || c.organizationName.toLowerCase() === rawOrgName.toLowerCase())
      );
      if (!matchedCompany) {
        results.push({
          row,
          email: data.email,
          status: "failed",
          reason: `Company "${rawCompanyName}" not found`,
        });
        continue;
      }
      resolvedCompanyId = matchedCompany._id;
      resolvedCompanyName = matchedCompany.name;
    }

    // Enforce one primary CEO per company
    if (data.tier === "CEO" && resolvedCompanyId) {
      const takenBy = ceoTakenByCompany.get(String(resolvedCompanyId));
      if (takenBy) {
        results.push({
          row,
          email: data.email,
          status: "failed",
          reason: `Company "${resolvedCompanyName}" already has a primary CEO (${takenBy})`,
        });
        continue;
      }
    }

    // Resolve OrgUnit
    let orgUnitId: Types.ObjectId | null = null;
    let orgUnitName = rawOrgName;
    if (data.tier === "DEPARTMENT_HEAD") {
      const matchedUnit = orgUnits.find(
        (u) =>
          u.name.toLowerCase() === (data.department?.trim() || "").toLowerCase() &&
          (!rawOrgName || u.organizationName.toLowerCase() === rawOrgName.toLowerCase()) &&
          (!resolvedCompanyId ||
            !u.companyId ||
            String(u.companyId) === String(resolvedCompanyId))
      );
      if (matchedUnit) {
        orgUnitId = matchedUnit._id;
        orgUnitName = matchedUnit.organizationName
          ? `${matchedUnit.name} — ${matchedUnit.organizationName}`
          : matchedUnit.name;
        resolvedDept = matchedUnit.name.toUpperCase().trim();
        if (matchedUnit.companyId && !resolvedCompanyId) {
          resolvedCompanyId = matchedUnit.companyId;
          resolvedCompanyName = matchedUnit.companyName ?? "";
        } else if (resolvedCompanyId && !matchedUnit.companyId) {
          await OrgUnit.updateOne(
            { _id: matchedUnit._id, tenantId: actor.tenantId },
            { $set: { companyId: resolvedCompanyId, companyName: resolvedCompanyName } }
          );
        }
      } else if (data.department?.trim() && rawOrgName) {
        orgUnitName = `${data.department.trim()} — ${rawOrgName}`;
      }
    } else if (rawOrgName) {
      const firstOrgUnit = orgUnits.find(
        (u) => u.organizationName.toLowerCase() === rawOrgName.toLowerCase()
      );
      if (firstOrgUnit) {
        orgUnitId = firstOrgUnit._id;
        orgUnitName = firstOrgUnit.organizationName;
      }
      if (data.tier === "CSUITE") {
        resolvedDept = orgUnitName.toUpperCase().trim();
      }
    }

    // Resolve Manager / Director
    let managerId: Types.ObjectId | string = actor.id;
    if (actor.hierarchyLevel === 0) {
      const dir =
        (data.directorEmail
          ? directorByEmail.get(data.directorEmail.toLowerCase())
          : undefined) ??
        (rawOrgName ? directorByOrg.get(rawOrgName.toLowerCase()) : undefined) ??
        directors[0];
      if (dir) managerId = dir._id;
    }

    try {
      const created = await User.create({
        tenantId: actor.tenantId,
        name: data.name.trim(),
        email: data.email,
        passwordHash: await bcrypt.hash(data.password, 10),
        passwordEncrypted: encryptSecret(data.password),
        roleCode,
        roleTitle,
        department: resolvedDept as DepartmentCode,
        tier: data.tier,
        hierarchyLevel: targetLevel,
        orgUnitId,
        orgUnitName,
        companyId: resolvedCompanyId,
        companyName: resolvedCompanyName,
        managerId,
        allowedModules: getModulesForTier(data.tier, resolvedDept as DepartmentCode),
        createdBy: actor.id,
        isActive: true,
      });

      if (data.tier === "CEO" && resolvedCompanyId) {
        ceoTakenByCompany.set(String(resolvedCompanyId), created.name);
        await Company.updateOne(
          { _id: resolvedCompanyId, tenantId: actor.tenantId },
          { $set: { primaryCeoId: created._id } }
        );
      }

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
  const count = (s: BulkAdminRowResult["status"]) =>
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
