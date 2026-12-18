import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargItemModel, getMargReturnModel } from "@/models/MargErp";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const data = await getMargReturnModel(conn).find({ tenantId: guard.user.tenantId }).sort({ returnDate: -1, createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Return = getMargReturnModel(conn);
  const Item = getMargItemModel(conn);

  const returnType: "SALES_RETURN" | "PURCHASE_RETURN" = body.returnType === "PURCHASE_RETURN" ? "PURCHASE_RETURN" : "SALES_RETURN";
  const count = await Return.countDocuments({ tenantId: guard.user.tenantId, returnType });
  const prefix = returnType === "SALES_RETURN" ? "CN" : "DN";

  const items = Array.isArray(body.items) ? body.items : [];
  let totalAmount = 0;
  const computed = [];

  for (const l of items) {
    const qty = Number(l.qty || 1);
    const rate = Number(l.rate || 0);
    const gstPct = Number(l.gstPct ?? 18);
    const amount = Math.round(qty * rate * (1 + gstPct / 100));
    totalAmount += amount;
    computed.push({ itemId: l.itemId || null, itemName: l.itemName, qty, rate, gstPct, amount });

    if (l.itemId) {
      // Sales return brings stock IN (+qty); Purchase return sends stock OUT (-qty)
      const delta = returnType === "SALES_RETURN" ? qty : -qty;
      await Item.updateOne({ _id: l.itemId, tenantId: guard.user.tenantId }, { $inc: { currentStock: delta } });
    }
  }

  const created = await Return.create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    returnNo: body.returnNo || `${prefix}-${1001 + count}`,
    returnType,
    returnDate: body.returnDate ? new Date(body.returnDate) : new Date(),
    ledgerId: body.ledgerId,
    ledgerName: body.ledgerName,
    billId: body.billId || null,
    billNo: body.billNo || "",
    items: computed,
    totalAmount,
    reason: body.reason || "",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const updated = await getMargReturnModel(conn).findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { reason: body.reason } },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Return = getMargReturnModel(conn);
  const Item = getMargItemModel(conn);

  const existing = await Return.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (existing) {
    for (const l of existing.items) {
      if (l.itemId) {
        const reverseDelta = existing.returnType === "SALES_RETURN" ? -l.qty : l.qty;
        await Item.updateOne({ _id: l.itemId, tenantId: guard.user.tenantId }, { $inc: { currentStock: reverseDelta } });
      }
    }
    await Return.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  }
  return NextResponse.json({ ok: true });
}
