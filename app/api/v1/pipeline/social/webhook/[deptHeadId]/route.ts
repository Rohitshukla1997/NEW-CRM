import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import {
  getL4SocialIntegrationModel,
  type L4SocialPlatform,
  type PipelineLeadSource,
} from "@/models/CrmPipeline";
import { upsertClientAndCreateLead } from "@/lib/crm/pipeline-scope";

/**
 * Public Meta verification challenge endpoint scoped to a specific Level 4 Dept Head.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ deptHeadId: string }> }
) {
  const { deptHeadId } = await context.params;
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && challenge) {
    const conn = await getCoreConnection();
    const L4Social = getL4SocialIntegrationModel(conn);
    const integration = Types.ObjectId.isValid(deptHeadId)
      ? await L4Social.findOne({ ownerId: deptHeadId, platform: "META_ADS" }).lean()
      : null;

    if (!integration || !integration.webhookKey || integration.webhookKey === token) {
      return new NextResponse(challenge, { status: 200 });
    }
    return NextResponse.json({ error: "Invalid verify token" }, { status: 403 });
  }

  return NextResponse.json({ ok: true, deptHeadId });
}

/**
 * Public L4-isolated webhook ingestion endpoint.
 * All incoming leads are stamped strictly with departmentHeadId = deptHeadId.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ deptHeadId: string }> }
) {
  const { deptHeadId } = await context.params;
  if (!Types.ObjectId.isValid(deptHeadId)) {
    return NextResponse.json({ error: "Invalid department head ID" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const l4User = await User.findOne({
    _id: deptHeadId,
    hierarchyLevel: 4,
    isActive: true,
  }).lean();

  if (!l4User) {
    return NextResponse.json(
      { error: "Level 4 Department Head not found" },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const platform = (searchParams.get("platform") || "META_ADS") as L4SocialPlatform;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // Optional webhook key validation for Google Ads / custom webhooks
  const L4Social = getL4SocialIntegrationModel(conn);
  const integration = await L4Social.findOne({
    tenantId: l4User.tenantId,
    ownerId: l4User._id,
    platform,
  });

  if (integration?.webhookKey && body.google_key && body.google_key !== integration.webhookKey) {
    return NextResponse.json({ error: "Invalid google_key" }, { status: 401 });
  }

  const sourceMap: Record<L4SocialPlatform, PipelineLeadSource> = {
    GOOGLE_CALENDAR: "manual",
    GOOGLE_ADS: "google_ads",
    META_ADS: "meta_ads",
    LINKEDIN_ADS: "linkedin_ads",
    FLIPKART: "flipkart",
    AMAZON: "amazon",
  };

  const name = String(body.name || body.full_name || "Webhook Lead").trim();
  const phone = String(body.phone || body.phone_number || "").trim();
  const email = String(body.email || "").trim();
  const leadTitle = String(
    body.leadTitle || body.campaign_name || `${platform.replace("_", " ")} Lead`
  ).trim();

  const { lead } = await upsertClientAndCreateLead(conn, {
    tenantId: String(l4User.tenantId),
    departmentHeadId: String(l4User._id),
    orgUnitId: l4User.orgUnitId ? String(l4User.orgUnitId) : null,
    department: l4User.department,
    createdById: String(l4User._id),
    createdByRole: l4User.roleTitle,
    clientName: name,
    leadTitle,
    phone,
    email,
    source: sourceMap[platform] ?? "manual",
    leadFrom: `${platform.replace("_", " ")} Webhook`,
    isTestLead: Boolean(body.is_test),
  });

  if (integration) {
    integration.syncedCount += 1;
    integration.lastSyncedAt = new Date();
    await integration.save();
  }

  return NextResponse.json({ ok: true, leadId: lead._id }, { status: 201 });
}
