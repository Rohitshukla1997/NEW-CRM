import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskAssignmentRuleModel } from "@/models/Helpdesk";
import { getUserModel } from "@/models/User";

const CreateRuleSchema = z.object({
  name: z.string().min(2),
  description: z.string().default(""),
  mode: z.enum(["DIRECT", "ROUND_ROBIN", "AUTOMATION"]).default("ROUND_ROBIN"),
  conditions: z
    .object({
      channel: z.string().optional(),
      priority: z.string().optional(),
      category: z.string().optional(),
      keyword: z.string().optional(),
    })
    .default({}),
  targetTeam: z.string().default("Technical Support"),
  agentPool: z
    .array(
      z.object({
        userId: z.string(),
        name: z.string(),
        email: z.string().default(""),
      })
    )
    .default([]),
  autoSetPriority: z.string().default(""),
  autoAddTag: z.string().default(""),
});

const PatchRuleSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Rule = getHelpdeskAssignmentRuleModel(conn);
  const User = getUserModel(conn);

  const [rules, agents] = await Promise.all([
    Rule.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    User.find({ tenantId: guard.user.tenantId, isActive: { $ne: false } })
      .select("_id fullName email department hierarchyLevel")
      .limit(100)
      .lean(),
  ]);

  return NextResponse.json({ rules, agents });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid rule" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Rule = getHelpdeskAssignmentRuleModel(conn);
  const created = await Rule.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    roundRobinIndex: 0,
    isActive: true,
    executionCount: 0,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchRuleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid rule update" }, { status: 400 });

  const conn = await getCoreConnection();
  const Rule = getHelpdeskAssignmentRuleModel(conn);
  const updated = await Rule.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { isActive: parsed.data.isActive } },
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
  const Rule = getHelpdeskAssignmentRuleModel(conn);
  await Rule.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
