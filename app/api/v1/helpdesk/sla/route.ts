import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskSlaPolicyModel, getHelpdeskTicketModel } from "@/models/Helpdesk";
import { ensureHelpdeskDefaults } from "@/lib/helpdesk/engine";

const CreateSlaSchema = z.object({
  name: z.string().min(2),
  description: z.string().default(""),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  category: z.string().default("ALL"),
  firstResponseMinutes: z.number().min(1),
  resolutionMinutes: z.number().min(5),
  businessHoursOnly: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});

const PatchSlaSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
  firstResponseMinutes: z.number().min(1).optional(),
  resolutionMinutes: z.number().min(5).optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);

  const Sla = getHelpdeskSlaPolicyModel(conn);
  const Ticket = getHelpdeskTicketModel(conn);

  const [policies, activeTickets] = await Promise.all([
    Sla.find({ tenantId: guard.user.tenantId }).sort({ createdAt: 1 }).lean(),
    Ticket.find({
      tenantId: guard.user.tenantId,
      status: { $in: ["OPEN", "REPLIED", "ON_HOLD", "OVERDUE"] },
    })
      .sort({ resolutionDueAt: 1 })
      .limit(100)
      .lean(),
  ]);

  return NextResponse.json({ policies, activeTickets });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateSlaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid SLA policy" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Sla = getHelpdeskSlaPolicyModel(conn);
  if (parsed.data.isDefault) {
    await Sla.updateMany({ tenantId: guard.user.tenantId }, { $set: { isDefault: false } });
  }
  const created = await Sla.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    isActive: true,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchSlaSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid SLA update" }, { status: 400 });

  const conn = await getCoreConnection();
  const Sla = getHelpdeskSlaPolicyModel(conn);
  const { id, ...rest } = parsed.data;
  const updated = await Sla.findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: rest },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const conn = await getCoreConnection();
  const Sla = getHelpdeskSlaPolicyModel(conn);
  await Sla.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
