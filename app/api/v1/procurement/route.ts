import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getPurchaseOrderModel } from "@/models/Phase3";
import { guardApiRoute } from "@/lib/auth/policy";

const CreatePoSchema = z.object({
  vendorName: z.string().min(2),
  itemSummary: z.string().min(2),
  amount: z.number().min(0),
});

const PatchPoSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["PO_ISSUED", "GRN_RECEIVED", "THREE_WAY_MATCHED", "PAID"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "PurchaseOrder",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const PurchaseOrder = getPurchaseOrderModel(conn);

  const pos = await PurchaseOrder.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: pos });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreatePoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid PO payload" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "PurchaseOrder",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const PurchaseOrder = getPurchaseOrderModel(conn);
  const count = await PurchaseOrder.countDocuments({ tenantId: guard.user.tenantId });

  const created = await PurchaseOrder.create({
    tenantId: guard.user.tenantId,
    poNumber: `PO-${3001 + count}`,
    vendorName: parsed.data.vendorName.trim(),
    itemSummary: parsed.data.itemSummary.trim(),
    amount: parsed.data.amount,
    status: "PO_ISSUED",
    createdBy: guard.user.id,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchPoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid PO status" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "PurchaseOrder",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const PurchaseOrder = getPurchaseOrderModel(conn);

  const updated = await PurchaseOrder.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
