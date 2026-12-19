import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateOrgUnitSchema = z
  .object({
    organizationName: z
      .string()
      .min(2, "Organization name must be at least 2 characters")
      .trim(),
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
  const OrgUnit = getOrgUnitModel(conn);

  const view = searchParams.get("view");
  const orgNameParam = (searchParams.get("organizationName") ?? "").trim();

  if (view === "tree" && orgNameParam) {
    const User = getUserModel(conn);
    const [deptUnits, orgUsers] = await Promise.all([
      OrgUnit.find({
        tenantId: guard.user.tenantId,
        organizationName: orgNameParam,
        isActive: true,
      })
        .sort({ name: 1 })
        .lean(),
      User.find({
        tenantId: guard.user.tenantId,
        hierarchyLevel: { $in: [1, 2, 3, 4, 5, 6, 7] },
      })
        .select(
          "_id name email mobile employeeId roleCode roleTitle tier hierarchyLevel orgUnitId orgUnitName managerId isActive"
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
      isActive: u.isActive,
      children: [],
    });

    const userById = new Map(orgUsers.map((u) => [String(u._id), u]));

    const csuiteUsersRaw = orgUsers.filter(
      (u) => u.hierarchyLevel === 3 && u.orgUnitName === orgNameParam
    );
    const csuiteUsers = csuiteUsersRaw.map(toFlatNode);

    const departments = deptUnits.map((unit) => {
      const unitIdStr = String(unit._id);
      const expectedLabel = `${unit.name} — ${orgNameParam}`;
      const heads = orgUsers
        .filter(
          (u) =>
            u.hierarchyLevel === 4 &&
            (String(u.orgUnitId ?? "") === unitIdStr ||
              u.orgUnitName === expectedLabel ||
              u.orgUnitName === unit.name)
        )
        .map((h) => buildSubtree(h));
      return {
        _id: unitIdStr,
        name: unit.name,
        heads,
      };
    });

    // Resolve upper L1 Director(s) and L2 CEO(s) connected to this organization's L3/L4 users
    const directorMap = new Map<string, OrgTreeUser>();
    const ceoMap = new Map<string, OrgTreeUser>();
    const orgSeedUserIds = [
      ...csuiteUsersRaw.map((u) => String(u._id)),
      ...departments.flatMap((d) => d.heads.map((h) => h._id)),
    ];

    for (const seedId of orgSeedUserIds) {
      let curr = userById.get(seedId);
      for (let hop = 0; hop < 5 && curr?.managerId; hop++) {
        const mgr = userById.get(String(curr.managerId));
        if (!mgr) break;
        if (mgr.hierarchyLevel === 2) ceoMap.set(String(mgr._id), toFlatNode(mgr));
        if (mgr.hierarchyLevel === 1) directorMap.set(String(mgr._id), toFlatNode(mgr));
        curr = mgr;
      }
    }

    // Resolve L1 Director(s): prefer directors explicitly assigned to this organization,
    // then directors linked via managerId, then unassigned active tenant directors.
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
    const ceos =
      ceoMap.size > 0
        ? Array.from(ceoMap.values())
        : orgUsers.filter((u) => u.hierarchyLevel === 2 && u.isActive).map(toFlatNode);

    return NextResponse.json({
      data: {
        organizationName: orgNameParam,
        directors,
        ceos,
        csuiteUsers,
        departments,
      },
    });
  }

  const matchStage: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
    isActive: true,
  };
  if (search) {
    matchStage.$or = [
      { organizationName: { $regex: search, $options: "i" } },
      { name: { $regex: search, $options: "i" } },
    ];
  }

  const [agg] = await OrgUnit.aggregate([
    { $match: matchStage },
    { $sort: { name: 1 } },
    {
      $group: {
        _id: "$organizationName",
        departments: {
          $push: {
            _id: { $toString: "$_id" },
            name: "$name",
          },
        },
        createdAt: { $min: "$createdAt" },
      },
    },
    {
      $project: {
        _id: 0,
        organizationName: { $ifNull: ["$_id", "General Organization"] },
        departments: 1,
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

  const rows = agg?.data ?? [];
  const total = agg?.meta?.[0]?.total ?? 0;

  return NextResponse.json({
    data: rows,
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
    const OrgUnit = getOrgUnitModel(conn);

    const orgName = parsed.data.organizationName.trim();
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
        name: { $regex: `^${escapedDept}$`, $options: "i" },
      });
      if (existing) continue;

      const doc = await OrgUnit.create({
        tenantId: guard.user.tenantId,
        organizationName: orgName,
        name: deptName,
        isActive: true,
      });
      createdUnits.push(doc);
    }

    if (createdUnits.length === 0) {
      return NextResponse.json(
        { error: "All specified departments already exist in this organization" },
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
    const OrgUnit = getOrgUnitModel(conn);

    if ("id" in parsed.data) {
      const updates: Record<string, unknown> = {
        name: parsed.data.name.trim(),
      };
      if (parsed.data.organizationName) {
        updates.organizationName = parsed.data.organizationName.trim();
      }
      const updated = await OrgUnit.findOneAndUpdate(
        { _id: parsed.data.id, tenantId: guard.user.tenantId },
        { $set: updates },
        { returnDocument: "after" }
      );
      if (!updated) {
        return NextResponse.json({ error: "Organization unit not found" }, { status: 404 });
      }
      return NextResponse.json({ data: updated });
    }

    // Group update: rename organizationName and sync departments list
    const { oldOrganizationName, organizationName, departments } = parsed.data;
    const existingDocs = await OrgUnit.find({
      tenantId: guard.user.tenantId,
      organizationName: oldOrganizationName,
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
          name: cleanName,
          isActive: true,
        });
      }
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
      const deleted = await OrgUnit.findOneAndDelete({
        _id: id,
        tenantId: guard.user.tenantId,
      });
      if (!deleted) {
        return NextResponse.json({ error: "Department not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    if (organizationName) {
      await OrgUnit.deleteMany({
        tenantId: guard.user.tenantId,
        organizationName,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "Provide id or organizationName query parameter" },
      { status: 400 }
    );
  } catch (err) {
    console.error("[org DELETE]", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
