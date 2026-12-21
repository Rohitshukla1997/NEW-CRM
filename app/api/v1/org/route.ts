import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getCompanyModel } from "@/models/Company";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateOrgUnitSchema = z
  .object({
    organizationName: z
      .string()
      .min(2, "Organization name must be at least 2 characters")
      .trim(),
    companyId: z.string().trim().optional().nullable(),
    name: z.string().min(1).trim().optional(),
    departments: z.array(z.string().min(1).trim()).optional(),
  })
  .refine(
    (d) => (d.departments && d.departments.length > 0) || Boolean(d.name),
    { message: "At least one department is required" }
  );

const PatchOrgSchema = z.union([
  z.object({
    id: z.string().min(1),
    organizationName: z.string().min(2).trim().optional(),
    companyId: z.string().trim().optional().nullable(),
    name: z.string().min(1).trim(),
  }),
  z.object({
    oldOrganizationName: z.string().min(1).trim(),
    organizationName: z.string().min(2).trim(),
    departments: z
      .array(
        z.object({
          _id: z.string().optional(),
          name: z.string().min(1).trim(),
          companyId: z.string().trim().optional().nullable(),
        })
      )
      .min(1, "At least one department is required"),
  }),
]);

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "OrgUnit",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const sortOrder = searchParams.get("order") === "desc" ? -1 : 1;

  const conn = await getCoreConnection();
  const Company = getCompanyModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);

  const view = searchParams.get("view");
  const orgNameParam = (searchParams.get("organizationName") ?? "").trim();

  if (view === "tree" && orgNameParam) {
    const companyFilter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      organizationName: orgNameParam,
    };
    if ((guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) && guard.user.companyId) {
      companyFilter._id = guard.user.companyId;
    }

    const [deptUnits, orgCompanies, orgUsers] = await Promise.all([
      OrgUnit.find({
        tenantId: guard.user.tenantId,
        organizationName: orgNameParam,
        isActive: true,
      })
        .sort({ name: 1 })
        .lean(),
      Company.find(companyFilter).sort({ name: 1 }).lean(),
      User.find({
        tenantId: guard.user.tenantId,
        hierarchyLevel: { $in: [1, 2, 3, 4, 5, 6, 7] },
      })
        .select(
          "_id name email mobile employeeId roleCode roleTitle tier hierarchyLevel orgUnitId orgUnitName companyId companyName managerId isActive"
        )
        .sort({ hierarchyLevel: 1, name: 1 })
        .lean(),
    ]);

    interface OrgTreeUser {
      _id: string;
      name: string;
      email: string;
      mobile?: string;
      employeeId?: string;
      roleCode: string;
      roleTitle: string;
      tier: string;
      hierarchyLevel: number;
      orgUnitName?: string;
      companyId?: string | null;
      companyName?: string;
      isActive: boolean;
      children: OrgTreeUser[];
    }

    const byManager = new Map<string, typeof orgUsers>();
    for (const u of orgUsers) {
      const mId = u.managerId ? String(u.managerId) : "";
      if (!mId) continue;
      const list = byManager.get(mId) ?? [];
      list.push(u);
      byManager.set(mId, list);
    }

    const buildSubtree = (u: (typeof orgUsers)[number], depth = 0): OrgTreeUser => {
      const id = String(u._id);
      const kids =
        depth < 5
          ? (byManager.get(id) ?? [])
              .filter((c) => c.hierarchyLevel > u.hierarchyLevel)
              .map((c) => buildSubtree(c, depth + 1))
          : [];
      return {
        _id: id,
        name: u.name,
        email: u.email,
        mobile: u.mobile ?? "",
        employeeId: u.employeeId ?? "",
        roleCode: u.roleCode,
        roleTitle: u.roleTitle,
        tier: u.tier,
        hierarchyLevel: u.hierarchyLevel,
        orgUnitName: u.orgUnitName ?? "",
        companyId: u.companyId ? String(u.companyId) : null,
        companyName: u.companyName ?? "",
        isActive: u.isActive,
        children: kids,
      };
    };

    const toFlatNode = (u: (typeof orgUsers)[number]): OrgTreeUser => ({
      _id: String(u._id),
      name: u.name,
      email: u.email,
      mobile: u.mobile ?? "",
      employeeId: u.employeeId ?? "",
      roleCode: u.roleCode,
      roleTitle: u.roleTitle,
      tier: u.tier,
      hierarchyLevel: u.hierarchyLevel,
      orgUnitName: u.orgUnitName ?? "",
      companyId: u.companyId ? String(u.companyId) : null,
      companyName: u.companyName ?? "",
      isActive: u.isActive,
      children: [],
    });

    const mapDepartment = (unit: (typeof deptUnits)[number]) => {
      const unitIdStr = String(unit._id);
      const expectedLabel = `${unit.name} — ${orgNameParam}`;
      const heads = orgUsers
        .filter(
          (u) =>
            u.hierarchyLevel === 4 &&
            (String(u.orgUnitId ?? "") === unitIdStr ||
              (!u.companyId &&
                !unit.companyId &&
                (u.orgUnitName === expectedLabel || u.orgUnitName === unit.name)))
        )
        .map((h) => buildSubtree(h));
      return {
        _id: unitIdStr,
        name: unit.name,
        companyId: unit.companyId ? String(unit.companyId) : null,
        companyName: unit.companyName ?? "",
        heads,
      };
    };

    const countDeptMembers = (nodes: OrgTreeUser[]): number =>
      nodes.reduce((sum, n) => sum + 1 + countDeptMembers(n.children), 0);

    const userById = new Map(orgUsers.map((u) => [String(u._id), u]));

    // Build company sub-trees (each with its own primary CEO, C-Suite, and departments)
    const companies = orgCompanies.map((c) => {
      const cid = String(c._id);
      const companyCeo =
        orgUsers.find(
          (u) =>
            u.hierarchyLevel === 2 &&
            ((c.primaryCeoId && String(u._id) === String(c.primaryCeoId)) ||
              (u.companyId && String(u.companyId) === cid))
        ) ?? null;

      const companyCsuite = orgUsers
        .filter(
          (u) =>
            u.hierarchyLevel === 3 &&
            u.companyId &&
            String(u.companyId) === cid
        )
        .map(toFlatNode);

      const companyDepts = deptUnits
        .filter((d) => d.companyId && String(d.companyId) === cid)
        .map(mapDepartment);

      // Also include any direct department whose Dept Head (L4) is explicitly assigned to this company
      const assignedDeptIds = new Set(companyDepts.map((d) => d._id));
      for (const d of deptUnits) {
        if (d.companyId || assignedDeptIds.has(String(d._id))) continue;
        const mapped = mapDepartment(d);
        const matchingHeads = mapped.heads.filter((h) => h.companyId === cid);
        if (matchingHeads.length > 0) {
          companyDepts.push({
            ...mapped,
            companyId: cid,
            companyName: c.name,
            heads: matchingHeads,
          });
        }
      }

      const employeeCount =
        (companyCeo ? 1 : 0) +
        companyCsuite.length +
        companyDepts.reduce((acc, d) => acc + countDeptMembers(d.heads), 0);

      return {
        _id: cid,
        name: c.name,
        code: c.code ?? "",
        isActive: c.isActive,
        primaryCeo: companyCeo ? toFlatNode(companyCeo) : null,
        csuiteUsers: companyCsuite,
        departments: companyDepts,
        employeeCount,
      };
    });

    // Direct (org-level, companyId == null) C-Suite & departments for backward compatibility
    const directCsuiteRaw = orgUsers.filter(
      (u) => u.hierarchyLevel === 3 && !u.companyId && u.orgUnitName === orgNameParam
    );
    const csuiteUsers = directCsuiteRaw.map(toFlatNode);

    const placedHeadIds = new Set(
      companies.flatMap((c) => c.departments.flatMap((d) => d.heads.map((h) => h._id)))
    );
    const directDepartments = deptUnits
      .filter((d) => !d.companyId)
      .map((d) => {
        const mapped = mapDepartment(d);
        const unassignedHeads = mapped.heads.filter((h) => !placedHeadIds.has(h._id));
        if (mapped.heads.length > 0 && unassignedHeads.length === 0) return null;
        return { ...mapped, heads: unassignedHeads };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null);

    // Resolve upper L1 Director(s) and org-wide L2 CEO(s)
    const directorMap = new Map<string, OrgTreeUser>();
    const ceoMap = new Map<string, OrgTreeUser>();
    const orgSeedUserIds = [
      ...directCsuiteRaw.map((u) => String(u._id)),
      ...directDepartments.flatMap((d) => d.heads.map((h) => h._id)),
    ];

    for (const seedId of orgSeedUserIds) {
      let curr = userById.get(seedId);
      for (let hop = 0; hop < 5 && curr?.managerId; hop++) {
        const mgr = userById.get(String(curr.managerId));
        if (!mgr) break;
        if (mgr.hierarchyLevel === 2 && !mgr.companyId) {
          ceoMap.set(String(mgr._id), toFlatNode(mgr));
        }
        if (mgr.hierarchyLevel === 1) {
          directorMap.set(String(mgr._id), toFlatNode(mgr));
        }
        curr = mgr;
      }
    }

    const assignedDirectors = orgUsers
      .filter(
        (u) => u.hierarchyLevel === 1 && u.isActive && u.orgUnitName === orgNameParam
      )
      .map(toFlatNode);
    const directors =
      assignedDirectors.length > 0
        ? assignedDirectors
        : directorMap.size > 0
          ? Array.from(directorMap.values())
          : orgUsers
              .filter((u) => u.hierarchyLevel === 1 && u.isActive && !u.orgUnitName)
              .map(toFlatNode);

    // Org-wide CEOs (only those NOT assigned to a specific company)
    const ceos =
      ceoMap.size > 0
        ? Array.from(ceoMap.values())
        : orgUsers
            .filter(
              (u) =>
                u.hierarchyLevel === 2 &&
                u.isActive &&
                !u.companyId &&
                (u.orgUnitName === orgNameParam || !u.orgUnitName)
            )
            .map(toFlatNode);

    return NextResponse.json({
      data: {
        organizationName: orgNameParam,
        directors,
        ceos,
        csuiteUsers,
        companies,
        departments: directDepartments,
      },
    });
  }

  // List view (paginated organizations with optional nested companies + direct departments)
  const matchStage: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
    isActive: true,
  };
  if (guard.user.hierarchyLevel === 1 && guard.user.orgUnitName) {
    matchStage.organizationName = guard.user.orgUnitName;
  } else if (
    (guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) &&
    guard.user.orgUnitName
  ) {
    matchStage.organizationName = guard.user.orgUnitName;
  }
  if (search) {
    matchStage.$or = [
      { organizationName: { $regex: search, $options: "i" } },
      { name: { $regex: search, $options: "i" } },
      { companyName: { $regex: search, $options: "i" } },
    ];
  }

  const [agg] = await OrgUnit.aggregate([
    { $match: matchStage },
    { $sort: { name: 1 } },
    {
      $group: {
        _id: "$organizationName",
        allDepartments: {
          $push: {
            _id: { $toString: "$_id" },
            name: "$name",
            companyId: {
              $cond: [
                { $ifNull: ["$companyId", false] },
                { $toString: "$companyId" },
                null,
              ],
            },
            companyName: { $ifNull: ["$companyName", ""] },
          },
        },
        createdAt: { $min: "$createdAt" },
      },
    },
    {
      $project: {
        _id: 0,
        organizationName: { $ifNull: ["$_id", "General Organization"] },
        departments: {
          $filter: {
            input: "$allDepartments",
            as: "d",
            cond: { $eq: ["$$d.companyId", null] },
          },
        },
        companyDepartments: {
          $filter: {
            input: "$allDepartments",
            as: "d",
            cond: { $ne: ["$$d.companyId", null] },
          },
        },
        createdAt: 1,
      },
    },
    { $sort: { organizationName: sortOrder } },
    {
      $facet: {
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        meta: [{ $count: "total" }],
      },
    },
  ]);

  const rows = (agg?.data ?? []) as {
    organizationName: string;
    departments: { _id: string; name: string; companyId: string | null; companyName: string }[];
    companyDepartments: { _id: string; name: string; companyId: string | null; companyName: string }[];
    createdAt: Date;
  }[];
  const total = agg?.meta?.[0]?.total ?? 0;

  // Enrich each org group with its companies (including empty companies with 0 depts yet)
  const orgNames = rows.map((r) => r.organizationName);
  const companyListFilter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
    organizationName: { $in: orgNames },
  };
  if (
    (guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) &&
    guard.user.companyId
  ) {
    companyListFilter._id = new Types.ObjectId(guard.user.companyId);
  }

  const [companies, companyCeos, companyEmpCounts] =
    orgNames.length > 0
      ? await Promise.all([
          Company.find(companyListFilter).sort({ name: 1 }).lean(),
          User.find({
            tenantId: new Types.ObjectId(guard.user.tenantId),
            hierarchyLevel: 2,
            companyId: { $ne: null },
          })
            .select("_id name email companyId isActive")
            .lean(),
          User.aggregate([
            {
              $match: {
                tenantId: new Types.ObjectId(guard.user.tenantId),
                companyId: { $ne: null },
                isActive: true,
              },
            },
            { $group: { _id: "$companyId", count: { $sum: 1 } } },
          ]),
        ])
      : [[], [], []];

  const ceoByCompany = new Map<
    string,
    { _id: string; name: string; email: string; isActive: boolean }
  >();
  for (const ceo of companyCeos) {
    if (!ceo.companyId) continue;
    const key = String(ceo.companyId);
    if (!ceoByCompany.has(key) || ceo.isActive) {
      ceoByCompany.set(key, {
        _id: String(ceo._id),
        name: ceo.name,
        email: ceo.email,
        isActive: ceo.isActive,
      });
    }
  }
  const empCountMap = new Map<string, number>(
    companyEmpCounts.map((e: { _id: Types.ObjectId; count: number }) => [
      String(e._id),
      e.count,
    ])
  );

  const enrichedRows = rows.map((row) => {
    const orgCompanies = companies
      .filter((c) => c.organizationName === row.organizationName)
      .map((c) => {
        const cid = String(c._id);
        const depts = row.companyDepartments
          .filter((d) => d.companyId === cid)
          .map((d) => ({ _id: d._id, name: d.name }));
        return {
          _id: cid,
          name: c.name,
          code: c.code ?? "",
          isActive: c.isActive,
          primaryCeo: ceoByCompany.get(cid) ?? null,
          employeeCount: empCountMap.get(cid) ?? 0,
          departments: depts,
        };
      });

    return {
      organizationName: row.organizationName,
      departments: row.departments.map((d) => ({ _id: d._id, name: d.name })),
      companies: orgCompanies,
      createdAt: row.createdAt,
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
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateOrgUnitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 }
      );
    }

    const guard = await guardApiRoute(req, {
      resourceType: "OrgUnit",
      action: "create",
    });
    if (!guard.ok) return guard.response;

    if (guard.user.hierarchyLevel > 3) {
      return NextResponse.json(
        {
          error: "Forbidden",
          reason: "Only SuperAdmin, Director, CEO, or C-Suite can modify org structure",
        },
        { status: 403 }
      );
    }

    const conn = await getCoreConnection();
    const Company = getCompanyModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const orgName = parsed.data.organizationName.trim();
    if (
      guard.user.hierarchyLevel === 1 &&
      guard.user.orgUnitName &&
      guard.user.orgUnitName.toLowerCase() !== orgName.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Forbidden", reason: "You can only manage your assigned organization" },
        { status: 403 }
      );
    }

    let resolvedCompanyId: Types.ObjectId | null = null;
    let resolvedCompanyName = "";
    const requestedCompanyId = parsed.data.companyId || null;

    if (
      (guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) &&
      guard.user.companyId
    ) {
      if (requestedCompanyId && requestedCompanyId !== guard.user.companyId) {
        return NextResponse.json(
          { error: "Forbidden", reason: "You can only create departments in your assigned company" },
          { status: 403 }
        );
      }
      const company = await Company.findOne({
        _id: guard.user.companyId,
        tenantId: guard.user.tenantId,
      }).lean();
      if (company) {
        resolvedCompanyId = company._id;
        resolvedCompanyName = company.name;
      }
    } else if (requestedCompanyId) {
      const company = await Company.findOne({
        _id: requestedCompanyId,
        tenantId: guard.user.tenantId,
        organizationName: orgName,
      }).lean();
      if (!company) {
        return NextResponse.json(
          { error: "Selected company not found in this organization" },
          { status: 400 }
        );
      }
      resolvedCompanyId = company._id;
      resolvedCompanyName = company.name;
    }

    const rawDepts = parsed.data.departments?.length
      ? parsed.data.departments
      : parsed.data.name
        ? [parsed.data.name]
        : [];
    const uniqueDepts = Array.from(
      new Set(rawDepts.map((d) => d.trim()).filter(Boolean))
    );

    const createdUnits = [];
    for (const deptName of uniqueDepts) {
      const escapedOrg = orgName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escapedDept = deptName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const existing = await OrgUnit.findOne({
        tenantId: guard.user.tenantId,
        organizationName: { $regex: `^${escapedOrg}$`, $options: "i" },
        companyId: resolvedCompanyId,
        name: { $regex: `^${escapedDept}$`, $options: "i" },
      });
      if (existing) continue;

      const doc = await OrgUnit.create({
        tenantId: guard.user.tenantId,
        organizationName: orgName,
        companyId: resolvedCompanyId,
        companyName: resolvedCompanyName,
        name: deptName,
        isActive: true,
      });
      createdUnits.push(doc);
    }

    if (createdUnits.length === 0) {
      return NextResponse.json(
        { error: "All specified departments already exist in this scope" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { data: createdUnits.length === 1 ? createdUnits[0] : createdUnits },
      { status: 201 }
    );
  } catch (err) {
    console.error("[org POST]", err);
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, {
      resourceType: "OrgUnit",
      action: "update",
    });
    if (!guard.ok) return guard.response;

    if (guard.user.hierarchyLevel > 3) {
      return NextResponse.json(
        {
          error: "Forbidden",
          reason: "Only SuperAdmin, Director, CEO, or C-Suite can modify org structure",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = PatchOrgSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const Company = getCompanyModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    if ("id" in parsed.data) {
      const target = await OrgUnit.findOne({
        _id: parsed.data.id,
        tenantId: guard.user.tenantId,
      });
      if (!target) {
        return NextResponse.json({ error: "Organization unit not found" }, { status: 404 });
      }
      if (
        (guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) &&
        guard.user.companyId &&
        String(target.companyId ?? "") !== guard.user.companyId
      ) {
        return NextResponse.json(
          { error: "Forbidden", reason: "You can only update departments in your assigned company" },
          { status: 403 }
        );
      }

      const updates: Record<string, unknown> = {
        name: parsed.data.name.trim(),
      };
      if (parsed.data.organizationName) {
        updates.organizationName = parsed.data.organizationName.trim();
      }
      if (parsed.data.companyId !== undefined) {
        if (parsed.data.companyId) {
          const company = await Company.findOne({
            _id: parsed.data.companyId,
            tenantId: guard.user.tenantId,
          }).lean();
          if (!company) {
            return NextResponse.json({ error: "Company not found" }, { status: 400 });
          }
          updates.companyId = company._id;
          updates.companyName = company.name;
        } else {
          updates.companyId = null;
          updates.companyName = "";
        }
      }
      const updated = await OrgUnit.findOneAndUpdate(
        { _id: parsed.data.id, tenantId: guard.user.tenantId },
        { $set: updates },
        { returnDocument: "after" }
      );
      return NextResponse.json({ data: updated });
    }

    // Group update: rename organizationName and sync direct (companyId == null) departments
    const { oldOrganizationName, organizationName, departments } = parsed.data;
    const existingDocs = await OrgUnit.find({
      tenantId: guard.user.tenantId,
      organizationName: oldOrganizationName,
      companyId: null,
    }).lean();

    const keptIds = new Set(
      departments.map((d) => d._id).filter((id): id is string => Boolean(id))
    );
    const toDeleteIds = existingDocs
      .map((d) => String(d._id))
      .filter((id) => !keptIds.has(id));

    if (toDeleteIds.length > 0) {
      await OrgUnit.deleteMany({
        _id: { $in: toDeleteIds },
        tenantId: guard.user.tenantId,
      });
    }

    for (const dept of departments) {
      const cleanName = dept.name.trim();
      if (dept._id) {
        await OrgUnit.updateOne(
          { _id: dept._id, tenantId: guard.user.tenantId },
          { $set: { organizationName: organizationName.trim(), name: cleanName } }
        );
      } else {
        await OrgUnit.create({
          tenantId: guard.user.tenantId,
          organizationName: organizationName.trim(),
          companyId: null,
          companyName: "",
          name: cleanName,
          isActive: true,
        });
      }
    }

    if (organizationName.trim() !== oldOrganizationName) {
      await Promise.all([
        OrgUnit.updateMany(
          { tenantId: guard.user.tenantId, organizationName: oldOrganizationName },
          { $set: { organizationName: organizationName.trim() } }
        ),
        Company.updateMany(
          { tenantId: guard.user.tenantId, organizationName: oldOrganizationName },
          { $set: { organizationName: organizationName.trim() } }
        ),
      ]);
    }

    const refreshed = await OrgUnit.find({
      tenantId: guard.user.tenantId,
      organizationName: organizationName.trim(),
    })
      .sort({ name: 1 })
      .lean();

    return NextResponse.json({ data: refreshed });
  } catch (err) {
    console.error("[org PATCH]", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, {
      resourceType: "OrgUnit",
      action: "delete",
    });
    if (!guard.ok) return guard.response;

    if (guard.user.hierarchyLevel > 3) {
      return NextResponse.json(
        {
          error: "Forbidden",
          reason: "Only SuperAdmin, Director, CEO, or C-Suite can modify org structure",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const organizationName = searchParams.get("organizationName");

    const conn = await getCoreConnection();
    const OrgUnit = getOrgUnitModel(conn);

    if (id) {
      const target = await OrgUnit.findOne({ _id: id, tenantId: guard.user.tenantId }).lean();
      if (!target) {
        return NextResponse.json({ error: "Department not found" }, { status: 404 });
      }
      if (
        (guard.user.hierarchyLevel === 2 || guard.user.hierarchyLevel === 3) &&
        guard.user.companyId &&
        String(target.companyId ?? "") !== guard.user.companyId
      ) {
        return NextResponse.json(
          { error: "Forbidden", reason: "You can only delete departments in your assigned company" },
          { status: 403 }
        );
      }
      await OrgUnit.deleteOne({ _id: id, tenantId: guard.user.tenantId });
      return NextResponse.json({ success: true });
    }

    if (organizationName) {
      await OrgUnit.deleteMany({
        tenantId: guard.user.tenantId,
        organizationName,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "id or organizationName required" }, { status: 400 });
  } catch (err) {
    console.error("[org DELETE]", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
