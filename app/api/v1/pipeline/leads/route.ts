import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getCrmLeadModel, type PipelineLeadStatus } from "@/models/CrmPipeline";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildPipelineVisibilityFilter,
  normalizePhone,
  resolvePipelineScope,
  upsertClientAndCreateLead,
} from "@/lib/crm/pipeline-scope";

const CreateLeadSchema = z.object({
  leadTitle: z.string().min(2, "Lead title is required").max(160),
  name: z.string().min(2, "Contact name is required").max(120),
  phone: z.string().max(30).optional().default(""),
  email: z.string().email("Invalid email").or(z.literal("")).optional().default(""),
  shopName: z.string().max(120).optional().default(""),
  city: z.string().max(80).optional().default(""),
  state: z.string().max(80).optional().default(""),
  notes: z.string().max(600).optional().default(""),
  source: z
    .enum(["manual", "meta_ads", "google_ads", "linkedin_ads", "bulk_import", "flipkart", "amazon"])
    .default("manual"),
  leadFrom: z.string().max(80).optional().default("Direct"),
  value: z.number().min(0).optional().default(0),
});

const PatchLeadSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["new", "in-progress", "interested", "completed", "rejected"]).optional(),
  leadTitle: z.string().min(2).max(160).optional(),
  name: z.string().min(2).max(120).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().optional(),
  shopName: z.string().max(120).optional(),
  city: z.string().max(80).optional(),
  notes: z.string().max(600).optional(),
  value: z.number().min(0).optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "ALL").trim();
  const source = (searchParams.get("source") ?? "ALL").trim();
  const clientId = (searchParams.get("clientId") ?? "").trim();
  const fromDate = searchParams.get("from");
  const toDate = searchParams.get("to");

  const conn = await getCoreConnection();
  const CrmLead = getCrmLeadModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  const baseFilter = buildPipelineVisibilityFilter(scope);
  if (clientId && Types.ObjectId.isValid(clientId)) {
    baseFilter.clientId = new Types.ObjectId(clientId);
  }

  const countsAgg = await CrmLead.aggregate<{ _id: string; count: number; value: number }>([
    { $match: baseFilter },
    { $group: { _id: "$status", count: { $sum: 1 }, value: { $sum: "$value" } } },
  ]);

  const statusCounts: Record<PipelineLeadStatus | "ALL", number> = {
    ALL: 0,
    new: 0,
    "in-progress": 0,
    interested: 0,
    completed: 0,
    rejected: 0,
  };
  for (const c of countsAgg) {
    statusCounts.ALL += c.count;
    if (c._id in statusCounts) {
      statusCounts[c._id as PipelineLeadStatus] = c.count;
    }
  }

  const filter: Record<string, unknown> = { ...baseFilter };
  if (status && status !== "ALL") filter.status = status;
  if (source && source !== "ALL") filter.source = source;
  if (fromDate || toDate) {
    const range: Record<string, Date> = {};
    if (fromDate) range.$gte = new Date(fromDate);
    if (toDate) range.$lte = new Date(`${toDate}T23:59:59.999Z`);
    filter.createdAt = range;
  }

  if (search) {
    const searchClauses = [
      { leadCode: { $regex: search, $options: "i" } },
      { leadTitle: { $regex: search, $options: "i" } },
      { name: { $regex: search, $options: "i" } },
      { phone: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { shopName: { $regex: search, $options: "i" } },
      { city: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const [rows, total] = await Promise.all([
    CrmLead.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CrmLead.countDocuments(filter),
  ]);

  return NextResponse.json({ data: rows, meta: { total }, statusCounts });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const CrmLead = getCrmLeadModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  // Bulk delete
  if (body?.kind === "bulk_delete" && Array.isArray(body.ids)) {
    const validIds = (body.ids as string[])
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) {
      return NextResponse.json({ error: "No valid lead IDs provided" }, { status: 400 });
    }
    const res = await CrmLead.deleteMany({
      _id: { $in: validIds },
      tenantId: new Types.ObjectId(guard.user.tenantId),
    });
    return NextResponse.json({ ok: true, deletedCount: res.deletedCount });
  }

  // Smart bulk import with (phone + leadTitle) deduplication
  if (body?.kind === "bulk_import" && Array.isArray(body.rows)) {
    let createdCount = 0;
    let skippedCount = 0;

    for (const rawRow of body.rows as Array<Record<string, unknown>>) {
      const leadTitle = String(rawRow.leadTitle ?? "").trim();
      const name = String(rawRow.name ?? "").trim();
      const phone = normalizePhone(String(rawRow.phone ?? ""));
      const email = String(rawRow.email ?? "").trim().toLowerCase();
      if (!leadTitle || !name) {
        skippedCount += 1;
        continue;
      }

      // Skip duplicate (phone + leadTitle) in DB
      if (phone) {
        const dup = await CrmLead.exists({
          tenantId: guard.user.tenantId,
          departmentHeadId: scope.departmentHeadId
            ? new Types.ObjectId(scope.departmentHeadId)
            : null,
          phone,
          leadTitle: { $regex: `^${leadTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
        });
        if (dup) {
          skippedCount += 1;
          continue;
        }
      }

      await upsertClientAndCreateLead(conn, {
        tenantId: guard.user.tenantId,
        departmentHeadId: scope.departmentHeadId,
        orgUnitId: guard.user.orgUnitId,
        department: guard.user.department,
        createdById: guard.user.id,
        createdByRole: guard.user.roleTitle,
        clientName: name,
        leadTitle,
        phone,
        email,
        city: String(rawRow.city ?? ""),
        shopName: String(rawRow.shopName ?? ""),
        notes: String(rawRow.notes ?? ""),
        source: "bulk_import",
        leadFrom: "Excel/CSV Import",
      });
      createdCount += 1;
    }

    return NextResponse.json({
      ok: true,
      createdCount,
      skippedCount,
    }, { status: 201 });
  }

  const parsed = CreateLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid lead payload" },
      { status: 400 }
    );
  }

  const { client, lead } = await upsertClientAndCreateLead(conn, {
    tenantId: guard.user.tenantId,
    departmentHeadId: scope.departmentHeadId,
    orgUnitId: guard.user.orgUnitId,
    department: guard.user.department,
    createdById: guard.user.id,
    createdByRole: guard.user.roleTitle,
    clientName: parsed.data.name,
    leadTitle: parsed.data.leadTitle,
    phone: parsed.data.phone,
    email: parsed.data.email,
    shopName: parsed.data.shopName,
    city: parsed.data.city,
    state: parsed.data.state,
    notes: parsed.data.notes,
    source: parsed.data.source,
    leadFrom: parsed.data.leadFrom,
    value: parsed.data.value,
  });

  return NextResponse.json({ data: lead, client }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid lead update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const CrmLead = getCrmLeadModel(conn);

  const updates: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.leadTitle !== undefined) updates.leadTitle = parsed.data.leadTitle.trim();
  if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
  if (parsed.data.phone !== undefined) updates.phone = normalizePhone(parsed.data.phone);
  if (parsed.data.email !== undefined) updates.email = parsed.data.email.trim().toLowerCase();
  if (parsed.data.shopName !== undefined) updates.shopName = parsed.data.shopName.trim();
  if (parsed.data.city !== undefined) updates.city = parsed.data.city.trim();
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes.trim();
  if (parsed.data.value !== undefined) updates.value = parsed.data.value;

  const updated = await CrmLead.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid lead id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const CrmLead = getCrmLeadModel(conn);
  const res = await CrmLead.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  if (res.deletedCount === 0) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
