import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTenantModel } from "@/models/Tenant";
import { createOrDeduplicateLead } from "@/lib/crm/lead-service";

const MetaWebhookSchema = z.object({
  metaLeadId: z.string().min(2),
  name: z.string().min(2),
  company: z.string().default("Meta Lead Ads"),
  email: z.string().email(),
  phone: z.string().optional(),
  campaign: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const challenge = searchParams.get("hub.challenge");
  if (mode === "subscribe" && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: true, service: "meta-lead-webhook" });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = MetaWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid Meta Lead Ads payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const Tenant = getTenantModel(conn);
    const tenant = await Tenant.findOne({ status: "ACTIVE" }).lean();
    if (!tenant) {
      return NextResponse.json({ error: "No active tenant" }, { status: 404 });
    }

    const { lead, deduplicated } = await createOrDeduplicateLead({
      tenantId: String(tenant._id),
      name: parsed.data.name,
      company: parsed.data.company,
      email: parsed.data.email,
      phone: parsed.data.phone,
      source: parsed.data.campaign ? `Meta (${parsed.data.campaign})` : "Meta Lead Ads",
      metaLeadId: parsed.data.metaLeadId,
      value: 25000,
    });

    return NextResponse.json(
      { ok: true, leadCode: lead.leadCode, deduplicated },
      { status: deduplicated ? 200 : 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
