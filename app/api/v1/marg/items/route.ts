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
  const sp = req.nextUrl.searchParams;
  const companyId = sp.get("companyId");
  const search = (sp.get("search") || "").trim();
  const hasPagination = sp.has("page") || sp.has("limit");
  const page = Math.max(1, Number(sp.get("page") || 1) || 1);
  const limit = hasPagination
    ? Math.min(100, Math.max(1, Number(sp.get("limit") || 10) || 10))
    : 200;
  const skip = (page - 1) * limit;

  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ name: rx }, { code: rx }, { hsnCode: rx }, { batchNo: rx }];
  }

  const Item = getMargItemModel(conn);
  const [data, total] = await Promise.all([
    Item.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Item.countDocuments(query),
  ]);

  return NextResponse.json({
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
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
  const gstApplicable = body.gstApplicable !== false;
  const igstPct = gstApplicable ? Number(body.igstPct ?? body.gstPct ?? 18) : 0;
  const cgstPct = gstApplicable ? Number(body.cgstPct ?? igstPct / 2) : 0;
  const sgstPct = gstApplicable ? Number(body.sgstPct ?? igstPct / 2) : 0;
  const cessPct = gstApplicable ? Number(body.cessPct ?? 0) : 0;

  const created = await MargPostingEngine.runInTransaction(conn, async (session) => {
    const [doc] = await Item.create(
      [
        {
          tenantId: guard.user.tenantId,
          companyId: body.companyId || null,
          code: body.code || `ITM-${1001 + count}`,
          name: body.name,
          hsnCode: gstApplicable ? body.hsnCode || "" : "",
          unit: body.unit || "PCS",
          batchNo: body.batchNo || "",
          mrp: Number(body.mrp || 0),
          purchaseRate: Number(body.purchaseRate || 0),
          saleRate: Number(body.saleRate || 0),
          gstApplicable,
          gstPct: igstPct,
          cgstPct,
          sgstPct,
          igstPct,
          cessPct,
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
