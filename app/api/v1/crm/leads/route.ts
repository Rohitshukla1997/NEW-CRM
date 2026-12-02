import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getLeadModel, type LeadStage } from "@/models/Lead";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  createOrDeduplicateLead,
  seedInitialLeadsIfEmpty,
} from "@/lib/crm/lead-service";

const CreateLeadSchema = z.object({
  name: z.string().min(2),
  company: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  value: z.number().min(0).optional(),
  status: z.enum(["New", "Qualified", "Proposal", "Won", "Lost"]).optional(),
  source: z.string().optional(),
});

const BulkImportSchema = z.object({
  leads: z.array(CreateLeadSchema).min(1).max(100),
});

const PatchLeadSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["New", "Qualified", "Proposal", "Won", "Lost"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Lead",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  await seedInitialLeadsIfEmpty(guard.user.tenantId);

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "All").trim();
  const sort = searchParams.get("sort") ?? "createdAt";
  const order = searchParams.get("order") === "asc" ? 1 : -1;
  const fromDate = searchParams.get("from");
  const toDate = searchParams.get("to");

  const conn = await getCoreConnection();
  const Lead = getLeadModel(conn);

  const baseFilter: Record<string, unknown> = { tenantId: guard.user.tenantId };
  const allForCounts = await Lead.find(baseFilter).select("status value").lean();

  const statusCounts: Record<LeadStage | "All", number> = {
    All: allForCounts.length,
    New: 0,
    Qualified: 0,
    Proposal: 0,
    Won: 0,
    Lost: 0,
  };
  let totalPipeline = 0;
  let wonValue = 0;
  for (const item of allForCounts) {
    statusCounts[item.status] += 1;
    if (item.status !== "Lost") totalPipeline += item.value;
    if (item.status === "Won") wonValue += item.value;
  }

  const filter: Record<string, unknown> = { ...baseFilter };
  if (status && status !== "All") {
    filter.status = status;
  }
  if (search) {
    filter.$or = [
      { leadCode: { $regex: search, $options: "i" } },
      { name: { $regex: search, $options: "i" } },
      { company: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { ownerName: { $regex: search, $options: "i" } },
    ];
  }
  if (fromDate || toDate) {
    const dateRange: Record<string, Date> = {};
    if (fromDate) dateRange.$gte = new Date(fromDate);
    if (toDate) dateRange.$lte = new Date(toDate);
    filter.createdAt = dateRange;
  }

  const sortField = sort === "id" ? "leadCode" : sort === "owner" ? "ownerName" : sort;

  const [rows, totalCount] = await Promise.all([
    Lead.find(filter)
      .sort({ [sortField]: order })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Lead.countDocuments(filter),
  ]);

  const mapped = rows.map((r) => ({
    _id: String(r._id),
    id: r.leadCode,
    name: r.name,
    company: r.company,
    email: r.email,
    phone: r.phone || "+1 (415) 555-0199",
    value: r.value,
    status: r.status,
    owner: r.ownerName,
    source: r.source,
    score: r.score,
    createdAt: new Date(r.createdAt).toISOString().slice(0, 10),
  }));

  return NextResponse.json({
    data: mapped,
    meta: {
      totalCount,
      statusCounts,
      totalPipeline,
      wonValue,
      totalRecords: allForCounts.length,
    },
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  // Support bulk CSV/JSON lead import with deduplication
  if (Array.isArray(body?.leads)) {
    const bulkParsed = BulkImportSchema.safeParse(body);
    if (!bulkParsed.success) {
      return NextResponse.json(
        { error: "Invalid bulk import payload" },
        { status: 400 }
      );
    }

    const guard = await guardApiRoute(req, {
      resourceType: "Lead",
      action: "import",
    });
    if (!guard.ok) return guard.response;

    let createdCount = 0;
    let deduplicatedCount = 0;
    for (const item of bulkParsed.data.leads) {
      const { deduplicated } = await createOrDeduplicateLead({
        tenantId: guard.user.tenantId,
        name: item.name,
        company: item.company,
        email: item.email,
        phone: item.phone,
        value: item.value,
        status: item.status,
        source: item.source ?? "CSV Import",
        ownerName: guard.user.name,
        createdBy: guard.user.id,
      });
      if (deduplicated) deduplicatedCount += 1;
      else createdCount += 1;
    }

    return NextResponse.json(
      { ok: true, createdCount, deduplicatedCount },
      { status: 201 }
    );
  }

  const parsed = CreateLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid lead data" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Lead",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const { lead, deduplicated } = await createOrDeduplicateLead({
    tenantId: guard.user.tenantId,
    name: parsed.data.name,
    company: parsed.data.company,
    email: parsed.data.email,
    phone: parsed.data.phone,
    value: parsed.data.value,
    status: parsed.data.status,
    source: parsed.data.source,
    ownerName: guard.user.name,
    createdBy: guard.user.id,
  });

  return NextResponse.json(
    { data: lead, deduplicated },
    { status: deduplicated ? 200 : 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Lead",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Lead = getLeadModel(conn);

  const updated = await Lead.findOneAndUpdate(
    { tenantId: guard.user.tenantId, leadCode: parsed.data.id },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  return NextResponse.json({ data: updated });
}
