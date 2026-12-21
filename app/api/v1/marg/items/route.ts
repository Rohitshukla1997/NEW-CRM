import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargItemModel } from "@/models/MargErp";
import { MargInventoryService } from "@/lib/marg/inventory.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  const data = await getMargItemModel(conn).find(query).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Item = getMargItemModel(conn);
  const count = await Item.countDocuments({ tenantId: guard.user.tenantId });
  const opening = Number(body.openingStock || 0);
  const initialCurrent = body.currentStock !== undefined ? Number(body.currentStock) : opening;

  const created = await MargPostingEngine.runInTransaction(conn, async (session) => {
    const [doc] = await Item.create(
      [
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId || null,
          code: body.code || `ITM-${1001 + count}`,
          name: body.name,
          hsnCode: body.hsnCode || "",
          unit: body.unit || "PCS",
          batchNo: body.batchNo || "",
          mrp: Number(body.mrp || 0),
          purchaseRate: Number(body.purchaseRate || 0),
          saleRate: Number(body.saleRate || 0),
          gstPct: Number(body.gstPct ?? 18),
          openingStock: opening,
          currentStock: initialCurrent > 0 && body.companyId ? 0 : initialCurrent,
          barcode: body.barcode || "",
          warehouse: body.warehouse || "MAIN",
          minStock: Number(body.minStock || 0),
          maxStock: Number(body.maxStock || 0),
        },
      ],
      { session }
    );

    if (initialCurrent > 0 && body.companyId) {
      await MargInventoryService.recordMovement(
        conn,
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId,
          itemId: String(doc._id),
          movementType: "OPENING_STOCK",
          direction: "IN",
          qty: initialCurrent,
          rate: Number(body.purchaseRate || 0),
          batchNo: body.batchNo || "DEFAULT",
          expiryDate: body.expiryDate || null,
          warehouse: body.warehouse || "MAIN",
          mrp: Number(body.mrp || 0),
          saleRate: Number(body.saleRate || 0),
          sourceDocId: String(doc._id),
          sourceDocType: "ITEM_OPENING",
          sourceDocNo: doc.code,
          notes: "Initial opening stock",
          createdById: guard.user.id,
        },
        session
      );
      doc.currentStock = initialCurrent;
    }

    return doc;
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...updates } = body;
  const conn = await getCoreConnection();
  const updated = await getMargItemModel(conn).findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  await getMargItemModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
