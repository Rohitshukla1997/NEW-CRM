import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getProductModel, getSalesOrderModel } from "@/models/Commerce";
import { getNumberSequenceModel } from "@/models/MasterSetting";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateOrderSchema = z.object({
  source: z
    .enum(["DIRECT", "MANUAL", "AMAZON", "FLIPKART", "SHOPIFY", "SOCIAL"])
    .default("MANUAL"),
  customerName: z.string().min(2),
  sku: z.string().min(2),
  qty: z.number().int().min(1).default(1),
  totalAmount: z.number().min(0),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "SalesOrder",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SalesOrder = getSalesOrderModel(conn);

  const count = await SalesOrder.countDocuments({ tenantId: guard.user.tenantId });
  if (count === 0) {
    await SalesOrder.insertMany([
      {
        tenantId: guard.user.tenantId,
        orderNumber: "ORD-02001",
        source: "AMAZON",
        customerName: "Apex Fleet Pvt Ltd",
        sku: "AIS-140-PRO",
        qty: 10,
        totalAmount: 45000,
        fulfillmentStatus: "IN_TRANSIT",
      },
      {
        tenantId: guard.user.tenantId,
        orderNumber: "ORD-02002",
        source: "FLIPKART",
        customerName: "Vertex Logistics",
        sku: "AIS-140-PRO",
        qty: 5,
        totalAmount: 22500,
        fulfillmentStatus: "TO_DISPATCH",
      },
      {
        tenantId: guard.user.tenantId,
        orderNumber: "ORD-02003",
        source: "MANUAL",
        customerName: "State Police Patrol Unit",
        sku: "EPATROL-RFID",
        qty: 20,
        totalAmount: 136000,
        fulfillmentStatus: "COMPLETED",
      },
    ]);
  }

  const orders = await SalesOrder.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: orders });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid order" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "SalesOrder",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SalesOrder = getSalesOrderModel(conn);
  const Product = getProductModel(conn);
  const NumberSequence = getNumberSequenceModel(conn);

  const seq = await NumberSequence.findOneAndUpdate(
    { tenantId: guard.user.tenantId, docType: "ORDER" },
    { $inc: { nextNumber: 1 }, $setOnInsert: { prefix: "ORD-", padding: 5 } },
    { upsert: true, returnDocument: "after" }
  );

  const orderNumber = `${seq.prefix}${String(seq.nextNumber).padStart(seq.padding, "0")}`;

  // Reserve/decrement stock if matching SKU exists
  await Product.findOneAndUpdate(
    {
      tenantId: guard.user.tenantId,
      sku: parsed.data.sku.toUpperCase().trim(),
      stockQty: { $gte: parsed.data.qty },
    },
    { $inc: { stockQty: -parsed.data.qty } }
  );

  const created = await SalesOrder.create({
    tenantId: guard.user.tenantId,
    orderNumber,
    source: parsed.data.source,
    customerName: parsed.data.customerName.trim(),
    sku: parsed.data.sku.toUpperCase().trim(),
    qty: parsed.data.qty,
    totalAmount: parsed.data.totalAmount,
    fulfillmentStatus: "TO_ACCEPT",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

const PatchOrderSchema = z.object({
  id: z.string().min(1),
  fulfillmentStatus: z.enum([
    "TO_ACCEPT",
    "TO_PACK",
    "TO_DISPATCH",
    "IN_TRANSIT",
    "COMPLETED",
    "CANCELLED_RETURN",
  ]),
});

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "SalesOrder",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const SalesOrder = getSalesOrderModel(conn);

  const updated = await SalesOrder.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { fulfillmentStatus: parsed.data.fulfillmentStatus } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
