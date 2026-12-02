import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getLegalContractModel,
  getWorkflowDefinitionModel,
} from "@/models/Phase4";
import { guardApiRoute } from "@/lib/auth/policy";

const LegalPostSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("contract"),
    title: z.string().min(2),
    counterparty: z.string().min(2),
    contractType: z.enum(["NDA", "MSA", "TENDER", "VENDOR_SLA"]).default("MSA"),
    expiresAt: z.string().min(8),
  }),
  z.object({
    kind: z.literal("workflow"),
    name: z.string().min(2),
    triggerEvent: z.string().min(2),
    actionSummary: z.string().min(2),
  }),
]);

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "LegalContract",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const LegalContract = getLegalContractModel(conn);
  const WorkflowDefinition = getWorkflowDefinitionModel(conn);

  const [contracts, workflows] = await Promise.all([
    LegalContract.find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .lean(),
    WorkflowDefinition.find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return NextResponse.json({ data: { contracts, workflows } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = LegalPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid legal/workflow payload" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "LegalContract",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();

  if (parsed.data.kind === "workflow") {
    const WorkflowDefinition = getWorkflowDefinitionModel(conn);
    const created = await WorkflowDefinition.create({
      tenantId: guard.user.tenantId,
      name: parsed.data.name,
      triggerEvent: parsed.data.triggerEvent,
      actionSummary: parsed.data.actionSummary,
      isActive: true,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  const LegalContract = getLegalContractModel(conn);
  const count = await LegalContract.countDocuments({ tenantId: guard.user.tenantId });
  const created = await LegalContract.create({
    tenantId: guard.user.tenantId,
    contractNumber: `CNT-${7001 + count}`,
    title: parsed.data.title,
    counterparty: parsed.data.counterparty,
    contractType: parsed.data.contractType,
    expiresAt: parsed.data.expiresAt,
    status: "ACTIVE",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
