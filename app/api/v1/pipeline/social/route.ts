import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getL4SocialIntegrationModel,
  type L4SocialPlatform,
  type PipelineLeadSource,
} from "@/models/CrmPipeline";
import { guardApiRoute } from "@/lib/auth/policy";
import { encryptSecret, upsertClientAndCreateLead } from "@/lib/crm/pipeline-scope";

const PLATFORMS: L4SocialPlatform[] = [
  "GOOGLE_CALENDAR",
  "GOOGLE_ADS",
  "META_ADS",
  "LINKEDIN_ADS",
  "FLIPKART",
  "AMAZON",
];

const ConnectSchema = z.object({
  kind: z.literal("connect"),
  platform: z.enum([
    "GOOGLE_CALENDAR",
    "GOOGLE_ADS",
    "META_ADS",
    "LINKEDIN_ADS",
    "FLIPKART",
    "AMAZON",
  ]),
  accountLabel: z.string().max(120).optional().default(""),
  clientId: z.string().max(200).optional().default(""),
  clientSecret: z.string().max(500).optional().default(""),
  accessToken: z.string().max(1000).optional().default(""),
  pageId: z.string().max(120).optional().default(""),
  pageName: z.string().max(120).optional().default(""),
});

const TestSyncSchema = z.object({
  kind: z.enum(["test_lead", "sync"]),
  platform: z.enum([
    "GOOGLE_CALENDAR",
    "GOOGLE_ADS",
    "META_ADS",
    "LINKEDIN_ADS",
    "FLIPKART",
    "AMAZON",
  ]),
  testName: z.string().optional(),
  testPhone: z.string().optional(),
  testEmail: z.string().optional(),
});

function checkLevel4Only(hierarchyLevel: number | undefined) {
  if (Number(hierarchyLevel) !== 4) {
    return NextResponse.json(
      {
        error:
          "Forbidden: Only Level 4 (Department Head) can configure Social Media & Integration connections.",
      },
      { status: 403 }
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "read" });
  if (!guard.ok) return guard.response;

  const forbidden = checkLevel4Only(guard.user.hierarchyLevel);
  if (forbidden) return forbidden;

  const conn = await getCoreConnection();
  const L4Social = getL4SocialIntegrationModel(conn);

  const docs = await L4Social.find({
    tenantId: guard.user.tenantId,
    ownerId: guard.user.id,
  }).lean();

  const byPlatform = new Map(docs.map((d) => [d.platform, d]));

  const items = PLATFORMS.map((platform) => {
    const existing = byPlatform.get(platform);
    return {
      platform,
      status: existing?.status ?? "DISCONNECTED",
      accountLabel: existing?.accountLabel ?? "",
      pageId: existing?.pageId ?? "",
      pageName: existing?.pageName ?? "",
      clientId: existing?.clientId ?? "",
      webhookKey: existing?.webhookKey ?? "",
      webhookUrl:
        existing?.webhookUrl ||
        `/api/v1/pipeline/social/webhook/${guard.user.id}?platform=${platform}`,
      syncedCount: existing?.syncedCount ?? 0,
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      hasSecret: Boolean(existing?.encryptedSecret || existing?.encryptedToken),
    };
  });

  return NextResponse.json({
    data: items,
    owner: {
      id: guard.user.id,
      name: guard.user.name,
      department: guard.user.department,
      orgUnitName: guard.user.orgUnitName ?? "",
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
  if (!guard.ok) return guard.response;

  const forbidden = checkLevel4Only(guard.user.hierarchyLevel);
  if (forbidden) return forbidden;

  const body = await req.json();
  const conn = await getCoreConnection();
  const L4Social = getL4SocialIntegrationModel(conn);

  if (body?.kind === "test_lead" || body?.kind === "sync") {
    const parsed = TestSyncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid sync payload" }, { status: 400 });
    }

    const sourceMap: Record<L4SocialPlatform, PipelineLeadSource> = {
      GOOGLE_CALENDAR: "manual",
      GOOGLE_ADS: "google_ads",
      META_ADS: "meta_ads",
      LINKEDIN_ADS: "linkedin_ads",
      FLIPKART: "flipkart",
      AMAZON: "amazon",
    };

    const platform = parsed.data.platform;
    const integration = await L4Social.findOne({
      tenantId: guard.user.tenantId,
      ownerId: guard.user.id,
      platform,
    });

    if (!integration || integration.status !== "CONNECTED") {
      return NextResponse.json(
        { error: `Please connect ${platform.replace("_", " ")} first` },
        { status: 400 }
      );
    }

    const sampleName =
      parsed.data.testName?.trim() || `${platform.replace("_", " ")} Lead`;
    const samplePhone =
      parsed.data.testPhone?.trim() ||
      `98${Math.floor(10000000 + Math.random() * 89999999)}`;
    const sampleEmail =
      parsed.data.testEmail?.trim() ||
      `lead.${Date.now().toString().slice(-5)}@example.com`;

    const { lead } = await upsertClientAndCreateLead(conn, {
      tenantId: guard.user.tenantId,
      departmentHeadId: guard.user.id,
      orgUnitId: guard.user.orgUnitId,
      department: guard.user.department,
      createdById: guard.user.id,
      createdByRole: guard.user.roleTitle,
      clientName: sampleName,
      leadTitle: `${platform.replace("_", " ")} Inquiry`,
      phone: samplePhone,
      email: sampleEmail,
      source: sourceMap[platform],
      leadFrom: platform.replace("_", " "),
      isTestLead: parsed.data.kind === "test_lead",
      notes: `Ingested via L4 isolated ${platform} integration`,
    });

    integration.syncedCount += 1;
    integration.lastSyncedAt = new Date();
    await integration.save();

    return NextResponse.json({ data: lead, syncedCount: integration.syncedCount }, { status: 201 });
  }

  const parsed = ConnectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid integration payload" },
      { status: 400 }
    );
  }

  const webhookKey = `l4_${randomBytes(12).toString("hex")}`;
  const webhookUrl = `/api/v1/pipeline/social/webhook/${guard.user.id}?platform=${parsed.data.platform}`;

  const updated = await L4Social.findOneAndUpdate(
    {
      tenantId: new Types.ObjectId(guard.user.tenantId),
      ownerId: new Types.ObjectId(guard.user.id),
      platform: parsed.data.platform,
    },
    {
      $set: {
        orgUnitId:
          guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
            ? new Types.ObjectId(guard.user.orgUnitId)
            : null,
        orgUnitName: guard.user.orgUnitName ?? "",
        department: guard.user.department || "SALES",
        status: "CONNECTED",
        accountLabel: parsed.data.accountLabel.trim() || `${guard.user.name} (${parsed.data.platform})`,
        pageId: parsed.data.pageId.trim(),
        pageName: parsed.data.pageName.trim(),
        clientId: parsed.data.clientId.trim(),
        ...(parsed.data.clientSecret
          ? { encryptedSecret: encryptSecret(parsed.data.clientSecret) }
          : {}),
        ...(parsed.data.accessToken
          ? { encryptedToken: encryptSecret(parsed.data.accessToken) }
          : {}),
        webhookKey,
        webhookUrl,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  return NextResponse.json({ data: updated }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
  if (!guard.ok) return guard.response;

  const forbidden = checkLevel4Only(guard.user.hierarchyLevel);
  if (forbidden) return forbidden;

  const { searchParams } = new URL(req.url);
  const platform = searchParams.get("platform") as L4SocialPlatform | null;
  if (!platform || !PLATFORMS.includes(platform)) {
    return NextResponse.json({ error: "Valid platform is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const L4Social = getL4SocialIntegrationModel(conn);

  await L4Social.findOneAndUpdate(
    {
      tenantId: guard.user.tenantId,
      ownerId: guard.user.id,
      platform,
    },
    {
      $set: {
        status: "DISCONNECTED",
        encryptedSecret: "",
        encryptedToken: "",
      },
    }
  );

  return NextResponse.json({ ok: true });
}
