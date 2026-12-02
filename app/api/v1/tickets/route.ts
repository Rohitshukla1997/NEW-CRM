import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getSupportTicketModel } from "@/models/Commerce";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateTicketSchema = z.object({
  kind: z.enum(["INSTALLATION", "SUPPORT"]).default("SUPPORT"),
  customerName: z.string().min(2),
  subject: z.string().min(3),
  technicianType: z.enum(["INHOUSE", "3RD_PARTY"]).default("INHOUSE"),
  assigneeName: z.string().default("Amit Kumar"),
});

const PatchTicketSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "SupportTicket",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SupportTicket = getSupportTicketModel(conn);

  const tickets = await SupportTicket.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: tickets });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid ticket" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "SupportTicket",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SupportTicket = getSupportTicketModel(conn);
  const count = await SupportTicket.countDocuments({ tenantId: guard.user.tenantId });

  const created = await SupportTicket.create({
    tenantId: guard.user.tenantId,
    ticketNumber: `TKT-${1001 + count}`,
    ...parsed.data,
    status: "OPEN",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "SupportTicket",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SupportTicket = getSupportTicketModel(conn);

  const updated = await SupportTicket.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
