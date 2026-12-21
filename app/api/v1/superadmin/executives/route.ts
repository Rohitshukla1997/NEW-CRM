import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";
import { decryptSecret, encryptSecret } from "@/lib/crm/pipeline-scope";
import { listDirectors } from "@/lib/superadmin/directors";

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
  organizationName: z.string().trim().optional(),
});

/** Max rows per bulk import request; each row needs a bcrypt hash. */
const BULK_IMPORT_MAX_ROWS = 200;

const BulkImportSchema = z.object({
  kind: z.literal("bulk_import"),
  rows: z
    .array(z.unknown())
    .min(1, "No rows to import")
    .max(BULK_IMPORT_MAX_ROWS, `At most ${BULK_IMPORT_MAX_ROWS} rows per import`),
});

export type BulkImportRowResult = {
  row: number;
  email: string;
  status: "created" | "skipped" | "failed";
  reason?: string;
};

const PatchDirectorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  roleTitle: z.string().min(2).optional(),
  organizationName: z.string().trim().optional(),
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

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  // Single-credential reveal: ?revealId=<directorId>
  const revealId = searchParams.get("revealId");
  if (revealId) {
    const target = await User.findOne({
      _id: revealId,
      tenantId: guard.user.tenantId,
      roleCode: "DIRECTOR",
    })
      .select("+passwordEncrypted email")
      .lean();
    if (!target) {
      return NextResponse.json({ error: "Director not found" }, { status: 404 });
    }
    const password = decryptSecret(target.passwordEncrypted ?? "");
    return NextResponse.json({
      data: { username: target.email, password: password || null },
    });
  }

  const result = await listDirectors({
    tenantId: guard.user.tenantId,
    // ?export=1 returns every matching row (same search/sort) for Excel/PDF export.
    all: searchParams.get("export") === "1",
    includePasswords:
      searchParams.get("export") === "1" &&
      searchParams.get("includePasswords") === "1",
    page: Number(searchParams.get("page") ?? 1),
    limit: Number(searchParams.get("limit") ?? 10),
    search: searchParams.get("search") ?? "",
    sort: searchParams.get("sort") ?? undefined,
    order: searchParams.get("order") === "asc" ? "asc" : "desc",
  });

  return NextResponse.json(result);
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

  if (body?.kind === "bulk_import") {
    return bulkImportDirectors(body, guard.user);
  }

  const parsed = CreateDirectorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid director payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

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
    passwordEncrypted: encryptSecret(parsed.data.password),
    roleCode: "DIRECTOR",
    roleTitle: parsed.data.roleTitle?.trim() || "Managing Director",
    department: "GOVERNANCE",
    tier: "DIRECTOR",
    hierarchyLevel: 1,
    orgUnitName: parsed.data.organizationName?.trim() || "",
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
        organizationName: created.orgUnitName ?? "",
        isActive: created.isActive,
      },
    },
    { status: 201 }
  );
}

/**
 * Creates many directors in one request. Each row is validated on its own;
 * invalid rows and emails that already exist (in the DB or earlier in the
 * file) are reported back instead of failing the whole import.
 */
async function bulkImportDirectors(
  body: unknown,
  actor: { id: string; tenantId: string }
) {
  const parsed = BulkImportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid import payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);

  const results: BulkImportRowResult[] = [];
  const valid: { row: number; data: z.infer<typeof CreateDirectorSchema> }[] = [];
  const seen = new Set<string>();

  parsed.data.rows.forEach((raw, i) => {
    const row = i + 1;
    const rowParsed = CreateDirectorSchema.safeParse(raw);
    const rawEmail =
      raw && typeof raw === "object" && "email" in raw ? String(raw.email ?? "") : "";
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

  const existing = await User.find({ email: { $in: valid.map((v) => v.data.email) } })
    .select("email")
    .lean();
  const existingEmails = new Set(existing.map((u) => u.email));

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
    try {
      await User.create({
        tenantId: actor.tenantId,
        name: data.name.trim(),
        email: data.email,
        passwordHash: await bcrypt.hash(data.password, 10),
        passwordEncrypted: encryptSecret(data.password),
        roleCode: "DIRECTOR",
        roleTitle: data.roleTitle?.trim() || "Managing Director",
        department: "GOVERNANCE",
        tier: "DIRECTOR",
        hierarchyLevel: 1,
        orgUnitName: data.organizationName?.trim() || "",
        allowedModules: DIRECTOR_MODULES,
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
  const count = (s: BulkImportRowResult["status"]) =>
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
  if (parsed.data.roleTitle) updates.roleTitle = parsed.data.roleTitle.trim();
  if (typeof parsed.data.organizationName === "string") {
    updates.orgUnitName = parsed.data.organizationName.trim();
  }
  if (typeof parsed.data.isActive === "boolean") updates.isActive = parsed.data.isActive;
  if (parsed.data.newPassword) {
    updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    updates.passwordEncrypted = encryptSecret(parsed.data.newPassword);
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
