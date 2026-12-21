import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getCompanyModel } from "@/models/Company";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateCompanySchema = z.object({
  organizationName: z
    .string()
    .min(2, "Organization name must be at least 2 characters")
    .trim(),
  name: z.string().min(2, "Company name must be at least 2 characters").trim(),
  code: z.string().trim().max(20).optional().default(""),
  primaryCeoId: z.string().trim().optional().nullable(),
});

const PatchCompanySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).trim().optional(),
  code: z.string().trim().max(20).optional(),
  isActive: z.boolean().optional(),
  primaryCeoId: z.string().trim().optional().nullable(),
});

function canManageOrgCompanies(
  user: { hierarchyLevel: number; orgUnitName?: string },
  organizationName: string
): boolean {
  if (user.hierarchyLevel === 0) return true;
  if (user.hierarchyLevel === 1) {
    return (
      Boolean(user.orgUnitName) &&
      user.orgUnitName!.trim().toLowerCase() === organizationName.trim().toLowerCase()
    );
  }
  return false;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "OrgUnit",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const orgNameParam = (searchParams.get("organizationName") ?? "").trim();
  const search = (searchParams.get("search") ?? "").trim();
  const includeInactive = searchParams.get("includeInactive") === "1";

  const conn = await getCoreConnection();
  const Company = getCompanyModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);

  const filter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
  };
  if (!includeInactive) {
    filter.isActive = true;
  }

  // Enforce server-side isolation
  if (guard.user.hierarchyLevel === 1 && guard.user.orgUnitName) {
    filter.organizationName = guard.user.orgUnitName;
  } else if (guard.user.hierarchyLevel === 2 && guard.user.companyId) {
    filter._id = new Types.ObjectId(guard.user.companyId);
  } else if (guard.user.hierarchyLevel >= 3 && guard.user.companyId) {
    filter._id = new Types.ObjectId(guard.user.companyId);
  } else if (orgNameParam) {
    filter.organizationName = orgNameParam;
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { code: { $regex: escaped, $options: "i" } },
      { organizationName: { $regex: escaped, $options: "i" } },
    ];
  }

  const companies = await Company.find(filter).sort({ name: 1 }).lean();
  const companyIds = companies.map((c) => c._id);

  const [deptCounts, employeeCounts, ceos] = await Promise.all([
    companyIds.length > 0
      ? OrgUnit.aggregate([
          {
            $match: {
              tenantId: new Types.ObjectId(guard.user.tenantId),
              companyId: { $in: companyIds },
              isActive: true,
            },
          },
          { $group: { _id: "$companyId", count: { $sum: 1 } } },
        ])
      : [],
    companyIds.length > 0
      ? User.aggregate([
          {
            $match: {
              tenantId: new Types.ObjectId(guard.user.tenantId),
              companyId: { $in: companyIds },
              isActive: true,
            },
          },
          { $group: { _id: "$companyId", count: { $sum: 1 } } },
        ])
      : [],
    companyIds.length > 0
      ? User.find({
          tenantId: new Types.ObjectId(guard.user.tenantId),
          hierarchyLevel: 2,
          companyId: { $in: companyIds },
        })
          .select("_id name email companyId isActive")
          .lean()
      : [],
  ]);

  const deptCountMap = new Map<string, number>(
    deptCounts.map((d: { _id: Types.ObjectId; count: number }) => [String(d._id), d.count])
  );
  const empCountMap = new Map<string, number>(
    employeeCounts.map((e: { _id: Types.ObjectId; count: number }) => [String(e._id), e.count])
  );
  const ceoByCompany = new Map<
    string,
    { _id: string; name: string; email: string; isActive: boolean }
  >();
  for (const ceo of ceos) {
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

  return NextResponse.json({
    data: companies.map((c) => {
      const id = String(c._id);
      return {
        _id: id,
        organizationName: c.organizationName,
        name: c.name,
        code: c.code ?? "",
        primaryCeoId: c.primaryCeoId ? String(c.primaryCeoId) : null,
        primaryCeo: ceoByCompany.get(id) ?? null,
        departmentCount: deptCountMap.get(id) ?? 0,
        employeeCount: empCountMap.get(id) ?? 0,
        isActive: c.isActive,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "OrgUnit",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateCompanySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid company payload" },
      { status: 400 }
    );
  }

  const orgName = parsed.data.organizationName.trim();
  if (!canManageOrgCompanies(guard.user, orgName)) {
    return NextResponse.json(
      {
        error: "Forbidden",
        reason: "Only SuperAdmin or this organization's Director (L1) can create companies",
      },
      { status: 403 }
    );
  }

  const conn = await getCoreConnection();
  const Company = getCompanyModel(conn);
  const User = getUserModel(conn);

  const duplicate = await Company.findOne({
    tenantId: guard.user.tenantId,
    organizationName: orgName,
    name: parsed.data.name.trim(),
  }).lean();
  if (duplicate) {
    return NextResponse.json(
      { error: `Company "${parsed.data.name.trim()}" already exists in ${orgName}` },
      { status: 409 }
    );
  }

  let validatedCeoId: Types.ObjectId | null = null;
  if (parsed.data.primaryCeoId) {
    const ceo = await User.findOne({
      _id: parsed.data.primaryCeoId,
      tenantId: guard.user.tenantId,
      hierarchyLevel: 2,
      isActive: true,
    }).lean();
    if (!ceo) {
      return NextResponse.json(
        { error: "Selected CEO (L2) not found or inactive" },
        { status: 400 }
      );
    }
    if (ceo.companyId) {
      return NextResponse.json(
        {
          error: `${ceo.name} is already assigned as CEO of "${ceo.companyName || "another company"}"`,
        },
        { status: 409 }
      );
    }
    validatedCeoId = ceo._id;
  }

  const created = await Company.create({
    tenantId: guard.user.tenantId,
    organizationName: orgName,
    name: parsed.data.name.trim(),
    code: (parsed.data.code ?? "").trim().toUpperCase(),
    primaryCeoId: validatedCeoId,
    isActive: true,
  });

  if (validatedCeoId) {
    await User.updateOne(
      { _id: validatedCeoId, tenantId: guard.user.tenantId },
      {
        $set: {
          companyId: created._id,
          companyName: created.name,
          orgUnitName: orgName,
        },
      }
    );
  }

  return NextResponse.json(
    {
      data: {
        _id: String(created._id),
        organizationName: created.organizationName,
        name: created.name,
        code: created.code ?? "",
        primaryCeoId: created.primaryCeoId ? String(created.primaryCeoId) : null,
        isActive: created.isActive,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "OrgUnit",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchCompanySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid company update payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const Company = getCompanyModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);

  const company = await Company.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
  });
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  if (!canManageOrgCompanies(guard.user, company.organizationName)) {
    return NextResponse.json(
      {
        error: "Forbidden",
        reason: "Only SuperAdmin or this organization's Director (L1) can update companies",
      },
      { status: 403 }
    );
  }

  const nextName = parsed.data.name?.trim() ?? company.name;
  if (nextName !== company.name) {
    const duplicate = await Company.findOne({
      _id: { $ne: company._id },
      tenantId: guard.user.tenantId,
      organizationName: company.organizationName,
      name: nextName,
    }).lean();
    if (duplicate) {
      return NextResponse.json(
        { error: `Company "${nextName}" already exists in ${company.organizationName}` },
        { status: 409 }
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = nextName;
  if (parsed.data.code !== undefined) updates.code = parsed.data.code.trim().toUpperCase();
  if (typeof parsed.data.isActive === "boolean") updates.isActive = parsed.data.isActive;

  // Handle primary CEO assignment / reassignment
  if (parsed.data.primaryCeoId !== undefined) {
    const nextCeoIdStr = parsed.data.primaryCeoId || null;
    const prevCeoIdStr = company.primaryCeoId ? String(company.primaryCeoId) : null;

    if (nextCeoIdStr && nextCeoIdStr !== prevCeoIdStr) {
      const nextCeo = await User.findOne({
        _id: nextCeoIdStr,
        tenantId: guard.user.tenantId,
        hierarchyLevel: 2,
        isActive: true,
      }).lean();
      if (!nextCeo) {
        return NextResponse.json(
          { error: "Selected CEO (L2) not found or inactive" },
          { status: 400 }
        );
      }
      if (nextCeo.companyId && String(nextCeo.companyId) !== String(company._id)) {
        return NextResponse.json(
          {
            error: `${nextCeo.name} is already assigned as CEO of "${nextCeo.companyName || "another company"}"`,
          },
          { status: 409 }
        );
      }

      // Unassign previous CEO(s) of this company so exactly one primary CEO exists
      await User.updateMany(
        {
          tenantId: guard.user.tenantId,
          companyId: company._id,
          hierarchyLevel: 2,
          _id: { $ne: nextCeo._id },
        },
        { $set: { companyId: null, companyName: "" } }
      );

      await User.updateOne(
        { _id: nextCeo._id, tenantId: guard.user.tenantId },
        {
          $set: {
            companyId: company._id,
            companyName: nextName,
            orgUnitName: company.organizationName,
          },
        }
      );
      updates.primaryCeoId = nextCeo._id;
    } else if (!nextCeoIdStr && prevCeoIdStr) {
      await User.updateMany(
        {
          tenantId: guard.user.tenantId,
          companyId: company._id,
          hierarchyLevel: 2,
        },
        { $set: { companyId: null, companyName: "" } }
      );
      updates.primaryCeoId = null;
    }
  }

  const updated = await Company.findOneAndUpdate(
    { _id: company._id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();

  // Cascade company rename to OrgUnits & Users
  if (nextName !== company.name) {
    await Promise.all([
      OrgUnit.updateMany(
        { tenantId: guard.user.tenantId, companyId: company._id },
        { $set: { companyName: nextName } }
      ),
      User.updateMany(
        { tenantId: guard.user.tenantId, companyId: company._id },
        { $set: { companyName: nextName } }
      ),
    ]);
  }

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "OrgUnit",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Company id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Company = getCompanyModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);

  const company = await Company.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
  }).lean();
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  if (!canManageOrgCompanies(guard.user, company.organizationName)) {
    return NextResponse.json(
      {
        error: "Forbidden",
        reason: "Only SuperAdmin or this organization's Director (L1) can delete companies",
      },
      { status: 403 }
    );
  }

  const [activeDeptCount, activeUserCount] = await Promise.all([
    OrgUnit.countDocuments({
      tenantId: guard.user.tenantId,
      companyId: company._id,
      isActive: true,
    }),
    User.countDocuments({
      tenantId: guard.user.tenantId,
      companyId: company._id,
      isActive: true,
    }),
  ]);

  if (activeDeptCount > 0 || activeUserCount > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete "${company.name}" while it has ${activeDeptCount} active department(s) and ${activeUserCount} active employee(s). Reassign or deactivate them first.`,
      },
      { status: 409 }
    );
  }

  await Company.deleteOne({ _id: company._id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true, deletedId: id });
}
