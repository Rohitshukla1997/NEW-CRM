import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargItemModel } from "@/models/MargErp";
import { MargInventoryService } from "@/lib/marg/inventory.service";
import { MargPostingEngine } from "@/lib/marg/posting-engine";

const ITEM_TEXT = ["code", "name", "unit", "batchNo", "barcode", "warehouse", "fastSearch", "manufacturer", "itemGroup", "hsnDescription"] as const;
const ITEM_UPPER = new Set(["name", "unit", "warehouse", "fastSearch", "manufacturer", "itemGroup", "hsnDescription"]);
const ITEM_NUMBERS = ["mrp", "purchaseRate", "saleRate", "costRate", "rateB", "rateC", "conversionCase", "defaultSaleQty", "minStock", "maxStock"] as const;
const ITEM_FLAGS = ["isHidden", "allowDecimal", "allowNegative"] as const;
const ITEM_ENUMS: Record<string, string[]> = {
  status: ["CONTINUE", "DISCONTINUE"],
  itemKind: ["GOODS", "SERVICE"],
  taxability: ["TAXABLE", "EXEMPT", "NIL_RATED", "NON_GST"],
};

/** Known item fields from a request body, normalised; GST rates follow the taxability. */
function itemFields(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of ITEM_TEXT) {
    if (typeof body[k] !== "string") continue;
    const v = (body[k] as string).trim();
    out[k] = ITEM_UPPER.has(k) ? v.toUpperCase() : v;
  }
  for (const k of ITEM_NUMBERS) if (body[k] !== undefined && body[k] !== "") out[k] = Math.max(0, Number(body[k]) || 0);
  for (const k of ITEM_FLAGS) if (typeof body[k] === "boolean") out[k] = body[k];
  for (const [k, allowed] of Object.entries(ITEM_ENUMS)) {
    if (typeof body[k] === "string" && allowed.includes(body[k] as string)) out[k] = body[k];
  }
  if (typeof body.hsnCode === "string") out.hsnCode = body.hsnCode.trim().toUpperCase();

  // Taxable items carry GST rates; exempt / nil-rated / non-GST items are 0%.
  const taxable = out.taxability ? out.taxability === "TAXABLE" : body.gstApplicable !== false;
  if (body.taxability !== undefined || body.gstApplicable !== undefined || body.igstPct !== undefined || body.gstPct !== undefined) {
    const igst = taxable ? Number(body.igstPct ?? body.gstPct ?? 18) : 0;
    out.gstApplicable = taxable;
    out.igstPct = igst;
    out.gstPct = igst;
    out.cgstPct = taxable ? Number(body.cgstPct ?? igst / 2) : 0;
    out.sgstPct = taxable ? Number(body.sgstPct ?? igst / 2) : 0;
    out.cessPct = taxable ? Number(body.cessPct ?? 0) : 0;
    if (!out.taxability) out.taxability = taxable ? "TAXABLE" : "EXEMPT";
  }
  return out;
}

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
    query.$or = [
      { name: rx }, { code: rx }, { hsnCode: rx }, { batchNo: rx },
      { fastSearch: rx }, { manufacturer: rx }, { itemGroup: rx },
    ];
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
  const fields = itemFields({ gstApplicable: true, ...body });

  const created = await MargPostingEngine.runInTransaction(conn, async (session) => {
    const [doc] = await Item.create(
      [
        {
          ...fields,
          tenantId: guard.user.tenantId,
          companyId: body.companyId || null,
          code: (fields.code as string) || `ITM-${1001 + count}`,
          unit: (fields.unit as string) || "PCS",
          warehouse: (fields.warehouse as string) || "MAIN",
          openingStock: opening,
          currentStock: initialCurrent > 0 && body.companyId ? 0 : initialCurrent,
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
  const conn = await getCoreConnection();
  // Stock quantities change only through stock movements, never through this edit.
  const updated = await getMargItemModel(conn).findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: itemFields(body) },
    { returnDocument: "after", runValidators: true }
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
