import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCustomerModel, getHelpdeskTicketModel } from "@/models/Helpdesk";

const CreateCustomerSchema = z.object({
  name: z.string().min(2),
  email: z.string().default(""),
  phone: z.string().default(""),
  company: z.string().default(""),
  erpNextId: z.string().default(""),
  notes: z.string().default(""),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Customer = getHelpdeskCustomerModel(conn);
  const Ticket = getHelpdeskTicketModel(conn);

  const [customers, feedbackTickets] = await Promise.all([
    Customer.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    Ticket.find({
      tenantId: guard.user.tenantId,
      feedbackRating: { $ne: null },
    })
      .select("ticketNumber subject customerName customerEmail feedbackRating feedbackComment feedbackSubmittedAt assignedToName")
      .sort({ feedbackSubmittedAt: -1 })
      .limit(100)
      .lean(),
  ]);

  const ticketCounts = await Ticket.aggregate([
    { $match: { tenantId: guard.user.tenantId } },
    { $group: { _id: "$customerEmail", count: { $sum: 1 }, avgRating: { $avg: "$feedbackRating" } } },
  ]);
  const statsMap = new Map(ticketCounts.map((s) => [s._id, s]));

  const enriched = customers.map((c) => {
    const stat = statsMap.get(c.email);
    return {
      ...c,
      totalTickets: stat?.count ?? 0,
      avgRating: stat?.avgRating ? Number(stat.avgRating.toFixed(1)) : null,
    };
  });

  return NextResponse.json({ customers: enriched, feedbackTickets });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid customer" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Customer = getHelpdeskCustomerModel(conn);
  const created = await Customer.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    syncStatus: parsed.data.erpNextId ? "SYNCED" : "LOCAL",
    lastSyncedAt: parsed.data.erpNextId ? new Date() : null,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Customer = getHelpdeskCustomerModel(conn);

  if (body.action === "SYNC_ALL") {
    const res = await Customer.updateMany(
      { tenantId: guard.user.tenantId, syncStatus: { $ne: "SYNCED" } },
      { $set: { syncStatus: "SYNCED", lastSyncedAt: new Date() } }
    );
    return NextResponse.json({ syncedCount: res.modifiedCount });
  }

  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  if (body.action === "SYNC_ONE") {
    const updated = await Customer.findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      {
        $set: {
          syncStatus: "SYNCED",
          erpNextId: body.erpNextId || `CUST-${id.slice(-5).toUpperCase()}`,
          lastSyncedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    ).lean();
    return NextResponse.json({ data: updated });
  }

  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) updates.name = body.name;
  if (body.email !== undefined) updates.email = body.email;
  if (body.phone !== undefined) updates.phone = body.phone;
  if (body.company !== undefined) updates.company = body.company;
  if (body.erpNextId !== undefined) updates.erpNextId = body.erpNextId;
  if (body.notes !== undefined) updates.notes = body.notes;

  const updated = await Customer.findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const conn = await getCoreConnection();
  await getHelpdeskCustomerModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
