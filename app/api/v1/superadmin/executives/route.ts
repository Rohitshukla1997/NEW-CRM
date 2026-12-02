import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const MAX_DIRECTORS = 5;

const DIRECTOR_MODULES = [
  "overview",
  "org",
  "users",
  "policies",
  "audit",
  "leads",
  "deals",
  "tasks",
  "orders",
  "billing",
  "support",
  "hr",
  "procurement",
  "finance",
  "telemetry",
  "engineering",
  "legal",
  "portal",
  "contacts",
  "reports",
  "settings",
];

const CreateDirectorSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  roleTitle: z.string().min(2).optional(),
});

const PatchDirectorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  roleTitle: z.string().min(2).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).optional(),
});

function isSuperAdmin(user: { roleCode: string; tier: string }) {
  return user.roleCode === "SUPERADMIN" || user.tier === "SUPERADMIN";
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "DirectorCredential",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  if (!isSuperAdmin(guard.user)) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Only SuperAdmin can access Director provisioning" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const sort = searchParams.get("sort") ?? "createdAt";
  const order = searchParams.get("order") === "asc" ? 1 : -1;

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const baseFilter: Record<string, unknown> = {
    tenantId: guard.user.tenantId,
    roleCode: "DIRECTOR",
  };

  const filter: Record<string, unknown> = { ...baseFilter };
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { roleTitle: { $regex: search, $options: "i" } },
    ];
  }

  const allowedSortFields = new Set(["name", "email", "roleCode", "hierarchyLevel", "createdAt"]);
  const sortField = allowedSortFields.has(sort) ? sort : "createdAt";

  const [directors, total, directorCount] = await Promise.all([
    User.find(filter)
      .select("-passwordHash")
      .sort({ [sortField]: order })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    User.countDocuments(baseFilter),
  ]);

  return NextResponse.json({
    data: directors,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      directorCount,
      limits: {
        maxDirectors: MAX_DIRECTORS,
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "DirectorCredential",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (!isSuperAdmin(guard.user)) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Only SuperAdmin can create Director credentials" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = CreateDirectorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid director payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const currentCount = await User.countDocuments({
    tenantId: guard.user.tenantId,
    roleCode: "DIRECTOR",
  });
  if (currentCount >= MAX_DIRECTORS) {
    return NextResponse.json(
      { error: `Limit reached: maximum ${MAX_DIRECTORS} DIRECTOR profiles allowed` },
      { status: 400 }
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  const created = await User.create({
    tenantId: guard.user.tenantId,
    name: parsed.data.name.trim(),
    email: normalizedEmail,
    passwordHash,
    roleCode: "DIRECTOR",
    roleTitle: parsed.data.roleTitle?.trim() || "Managing Director",
    department: "GOVERNANCE",
    tier: "DIRECTOR",
    hierarchyLevel: 1,
    allowedModules: DIRECTOR_MODULES,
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
        hierarchyLevel: created.hierarchyLevel,
        isActive: created.isActive,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "DirectorCredential",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  if (!isSuperAdmin(guard.user)) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Only SuperAdmin can update Director credentials" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = PatchDirectorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const existing = await User.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
    roleCode: "DIRECTOR",
  });
  if (!existing) {
    return NextResponse.json({ error: "Director not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name) updates.name = parsed.data.name.trim();
  if (parsed.data.email) updates.email = parsed.data.email.toLowerCase().trim();
  if (typeof parsed.data.isActive === "boolean") updates.isActive = parsed.data.isActive;
  if (parsed.data.newPassword) {
    updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  }

  const updated = await User.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId, roleCode: "DIRECTOR" },
    { $set: updates },
    { returnDocument: "after" }
  ).select("-passwordHash");

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "DirectorCredential",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  if (!isSuperAdmin(guard.user)) {
    return NextResponse.json(
      { error: "Forbidden", reason: "Only SuperAdmin can delete Director credentials" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Director id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const deleted = await User.findOneAndDelete({
    _id: id,
    tenantId: guard.user.tenantId,
    roleCode: "DIRECTOR",
  });

  if (!deleted) {
    return NextResponse.json({ error: "Director not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, deletedId: id });
}
