import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getShopifyConfigModel } from "@/models/InventorySuite";
import { guardApiRoute } from "@/lib/auth/policy";
import { encryptSecret } from "@/lib/crm/pipeline-scope";

function requireL3OrL4(level: number | undefined) {
  if (level !== 3 && level !== 4) {
    return NextResponse.json(
      { error: "Forbidden: Shopify Integration is restricted to L3 (C-Suite) and L4 (Department Head)." },
      { status: 403 }
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "read" });
  if (!guard.ok) return guard.response;

  const denied = requireL3OrL4(guard.user.hierarchyLevel);
  if (denied) return denied;

  const conn = await getCoreConnection();
  const doc = await getShopifyConfigModel(conn)
    .findOne({ tenantId: guard.user.tenantId, ownerId: guard.user.id })
    .lean();

  return NextResponse.json({
    data: {
      storeDomain: doc?.storeDomain ?? "",
      clientId: doc?.clientId ?? "",
      status: doc?.status ?? "DISCONNECTED",
      webhookUrl: doc?.webhookUrl || `/api/v1/inventory/shopify/webhook?owner=${guard.user.id}`,
      syncedOrdersCount: doc?.syncedOrdersCount ?? 0,
      lastSyncedAt: doc?.lastSyncedAt ?? null,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const denied = requireL3OrL4(guard.user.hierarchyLevel);
  if (denied) return denied;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Shopify = getShopifyConfigModel(conn);

  if (body?.kind === "test_sync") {
    const updated = await Shopify.findOneAndUpdate(
      { tenantId: guard.user.tenantId, ownerId: guard.user.id },
      { $inc: { syncedOrdersCount: 1 }, $set: { lastSyncedAt: new Date() } },
      { returnDocument: "after" }
    );
    return NextResponse.json({ data: updated });
  }

  const storeDomain = String(body?.storeDomain ?? "").trim();
  if (!storeDomain) return NextResponse.json({ error: "Store domain is required" }, { status: 400 });

  const updated = await Shopify.findOneAndUpdate(
    { tenantId: new Types.ObjectId(guard.user.tenantId), ownerId: new Types.ObjectId(guard.user.id) },
    {
      $set: {
        orgUnitId:
          guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
            ? new Types.ObjectId(guard.user.orgUnitId)
            : null,
        storeDomain,
        clientId: String(body?.clientId ?? "").trim(),
        ...(body?.clientSecret ? { encryptedSecret: encryptSecret(String(body.clientSecret)) } : {}),
        webhookUrl: `/api/v1/inventory/shopify/webhook?owner=${guard.user.id}`,
        status: "CONNECTED",
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  return NextResponse.json({ data: updated }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const denied = requireL3OrL4(guard.user.hierarchyLevel);
  if (denied) return denied;

  const conn = await getCoreConnection();
  await getShopifyConfigModel(conn).findOneAndUpdate(
    { tenantId: guard.user.tenantId, ownerId: guard.user.id },
    { $set: { status: "DISCONNECTED", encryptedSecret: "" } }
  );
  return NextResponse.json({ ok: true });
}
