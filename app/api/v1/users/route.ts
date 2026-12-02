import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  roleCode: z.string().min(2),
  roleTitle: z.string().min(2),
  department: z.enum([
    "PLATFORM",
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
    "EXTERNAL",
  ]),
  tier: z.enum([
    "DIRECTOR",
    "CEO",
    "CSUITE",
    "DEPARTMENT_HEAD",
    "MANAGER",
    "TEAM_LEAD",
    "STAFF",
    "EXTERNAL",
  ]),
  hierarchyLevel: z.number().int().min(1).max(8),
  allowedModules: z.array(z.string()).default(["overview"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "User",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { user } = guard;
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 20)));
  const search = (searchParams.get("search") ?? "").trim();

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const filter: Record<string, unknown> = {
    tenantId: user.tenantId,
    roleCode: { $ne: "SUPERADMIN" },
    tier: { $ne: "SUPERADMIN" },
  };
  // Department heads & managers only see users in their own department at or below their level
  if (user.hierarchyLevel >= 3) {
    filter.department = user.department;
    filter.hierarchyLevel = { $gte: user.hierarchyLevel };
  }

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { roleTitle: { $regex: search, $options: "i" } },
      { department: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total] = await Promise.all([
    User.find(filter)
      .select("-passwordHash")
      .sort({ hierarchyLevel: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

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
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid user payload" },
        { status: 400 }
      );
    }

    const guard = await guardApiRoute(req, {
      resourceType: "User",
      action: "create",
      targetHierarchyLevel: parsed.data.hierarchyLevel,
      targetDepartment: parsed.data.department,
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const User = getUserModel(conn);

    const existing = await User.findOne({
      email: parsed.data.email.toLowerCase().trim(),
    });
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await User.create({
      tenantId: guard.user.tenantId,
      name: parsed.data.name.trim(),
      email: parsed.data.email.toLowerCase().trim(),
      passwordHash,
      roleCode: parsed.data.roleCode.toUpperCase().trim(),
      roleTitle: parsed.data.roleTitle.trim(),
      department: parsed.data.department,
      tier: parsed.data.tier,
      hierarchyLevel: parsed.data.hierarchyLevel,
      allowedModules: parsed.data.allowedModules,
      createdBy: guard.user.id,
      isActive: true,
    });

    return NextResponse.json(
      {
        data: {
          id: String(created._id),
          name: created.name,
          email: created.email,
          roleCode: created.roleCode,
          roleTitle: created.roleTitle,
          department: created.department,
          tier: created.tier,
          hierarchyLevel: created.hierarchyLevel,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create user";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
