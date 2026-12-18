import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getCrmClientModel, getCrmLeadModel } from "@/models/CrmPipeline";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildPipelineVisibilityFilter,
  normalizePhone,
  resolvePipelineScope,
} from "@/lib/crm/pipeline-scope";

const ClientSchema = z.object({
  clientName: z.string().min(2, "Client name is required").max(120),
  phone: z.string().max(30).optional().default(""),
  email: z.string().email("Invalid email").or(z.literal("")).optional().default(""),
  address: z.string().max(300).optional().default(""),
  city: z.string().max(80).optional().default(""),
  state: z.string().max(80).optional().default(""),
  companyName: z.string().max(120).optional().default(""),
  notes: z.string().max(500).optional().default(""),
});

const PatchClientSchema = ClientSchema.partial().extend({
  id: z.string().min(1),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();

  const conn = await getCoreConnection();
  const CrmClient = getCrmClientModel(conn);
  const CrmLead = getCrmLeadModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  const filter = buildPipelineVisibilityFilter(scope);
  if (search) {
    const searchClauses = [
      { clientName: { $regex: search, $options: "i" } },
      { phone: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { address: { $regex: search, $options: "i" } },
      { city: { $regex: search, $options: "i" } },
      { companyName: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const [rows, total] = await Promise.all([
    CrmClient.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CrmClient.countDocuments(filter),
  ]);

  // Attach lead counts per client
  const clientIds = rows.map((r) => r._id);
  const leadCountsAgg = await CrmLead.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { clientId: { $in: clientIds } } },
    { $group: { _id: "$clientId", count: { $sum: 1 } } },
  ]);
  const leadCountMap = new Map(leadCountsAgg.map((c) => [String(c._id), c.count]));

  const enriched = rows.map((r) => ({
    ...r,
    leadCount: leadCountMap.get(String(r._id)) ?? 0,
  }));

  return NextResponse.json({ data: enriched, meta: { total } });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();

  // Support bulk delete action via POST
  if (body?.kind === "bulk_delete" && Array.isArray(body.ids)) {
    const validIds = (body.ids as string[])
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) {
      return NextResponse.json({ error: "No valid client IDs provided" }, { status: 400 });
    }
    const conn = await getCoreConnection();
    const CrmClient = getCrmClientModel(conn);
    const res = await CrmClient.deleteMany({
      _id: { $in: validIds },
      tenantId: new Types.ObjectId(guard.user.tenantId),
    });
    return NextResponse.json({ ok: true, deletedCount: res.deletedCount });
  }

  const parsed = ClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid client payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const CrmClient = getCrmClientModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  const cleanPhone = normalizePhone(parsed.data.phone);
  const cleanEmail = parsed.data.email.trim().toLowerCase();

  const created = await CrmClient.create({
    tenantId: guard.user.tenantId,
    departmentHeadId: scope.departmentHeadId
      ? new Types.ObjectId(scope.departmentHeadId)
      : null,
    orgUnitId: guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null,
    department: guard.user.department || "SALES",
    createdById: guard.user.id,
    clientName: parsed.data.clientName.trim(),
    phone: cleanPhone,
    email: cleanEmail,
    address: parsed.data.address.trim(),
    city: parsed.data.city.trim(),
    state: parsed.data.state.trim(),
    companyName: parsed.data.companyName.trim(),
    notes: parsed.data.notes.trim(),
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid client update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const CrmClient = getCrmClientModel(conn);
  const CrmLead = getCrmLeadModel(conn);

  const updateFields: Record<string, unknown> = {};
  if (parsed.data.clientName !== undefined) updateFields.clientName = parsed.data.clientName.trim();
  if (parsed.data.phone !== undefined) updateFields.phone = normalizePhone(parsed.data.phone);
  if (parsed.data.email !== undefined) updateFields.email = parsed.data.email.trim().toLowerCase();
  if (parsed.data.address !== undefined) updateFields.address = parsed.data.address.trim();
  if (parsed.data.city !== undefined) updateFields.city = parsed.data.city.trim();
  if (parsed.data.state !== undefined) updateFields.state = parsed.data.state.trim();
  if (parsed.data.companyName !== undefined) updateFields.companyName = parsed.data.companyName.trim();
  if (parsed.data.notes !== undefined) updateFields.notes = parsed.data.notes.trim();

  const updated = await CrmClient.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updateFields },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  // Sync updated name/phone/email to linked leads
  await CrmLead.updateMany(
    { clientId: updated._id, tenantId: guard.user.tenantId },
    {
      $set: {
        name: updated.clientName,
        phone: updated.phone,
        email: updated.email,
      },
    }
  );

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid client id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const CrmClient = getCrmClientModel(conn);
  const res = await CrmClient.deleteOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (res.deletedCount === 0) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
