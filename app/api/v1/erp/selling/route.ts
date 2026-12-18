import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpSalesDocModel } from "@/models/ErpSuite";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Doc = getErpSalesDocModel(conn);
  const docs = await Doc.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).limit(150).lean();

  const totalRevenue = docs.reduce((s, d) => s + (d.totalAmount || 0), 0);
  const totalCost = docs.reduce((s, d) => s + (d.costPrice || 0) * (d.qty || 1), 0);

  return NextResponse.json({
    docs,
    analytics: {
      totalRevenue,
      grossProfit: totalRevenue - totalCost,
      marginPct: totalRevenue > 0 ? Math.round(((totalRevenue - totalCost) / totalRevenue) * 100) : 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Doc = getErpSalesDocModel(conn);
  const count = await Doc.countDocuments({ tenantId: guard.user.tenantId });

  const qty = Number(body.qty || 1);
  const rate = Number(body.rate || 0);
  const discountPct = Number(body.discountPct || 0);
  const totalAmount = Math.round(qty * rate * (1 - discountPct / 100));

  const created = await Doc.create({
    tenantId: guard.user.tenantId,
    docNumber: `SAL-${1001 + count}`,
    stage: body.stage || "QUOTATION",
    customerName: body.customerName,
    priceList: body.priceList || "Standard Selling",
    itemName: body.itemName,
    qty,
    rate,
    discountPct,
    costPrice: Number(body.costPrice || Math.round(rate * 0.7)),
    totalAmount,
    stockReserved: Boolean(body.stockReserved),
    loyaltyPoints: Math.floor(totalAmount / 100),
    status: "CONFIRMED",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Doc = getErpSalesDocModel(conn);
  const updated = await Doc.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { stage: body.stage, status: body.status, stockReserved: body.stockReserved } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
