import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getProductModel } from "@/models/Commerce";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateProductSchema = z.object({
  sku: z.string().min(2),
  name: z.string().min(2),
  category: z.enum(["HARDWARE", "SOFTWARE", "SUBSCRIPTION"]).default("HARDWARE"),
  unitPrice: z.number().min(0),
  gstRate: z.number().min(0).max(28).default(18),
  hsnCode: z.string().default("8526"),
  stockQty: z.number().int().min(0).default(10),
  warehouse: z.string().default("Mumbai Central"),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Product",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Product = getProductModel(conn);

  const count = await Product.countDocuments({ tenantId: guard.user.tenantId });
  if (count === 0) {
    await Product.insertMany([
      {
        tenantId: guard.user.tenantId,
        sku: "AIS-140-PRO",
        name: "AIS-140 GPS Tracker Pro",
        category: "HARDWARE",
        unitPrice: 4500,
        gstRate: 18,
        hsnCode: "8526",
        stockQty: 145,
        warehouse: "Mumbai Central",
      },
      {
        tenantId: guard.user.tenantId,
        sku: "PE-SCHOOL-1Y",
        name: "ParentsEye Bus Tracking (1Y SaaS)",
        category: "SUBSCRIPTION",
        unitPrice: 1200,
        gstRate: 18,
        hsnCode: "9983",
        stockQty: 999,
        warehouse: "Cloud License",
      },
      {
        tenantId: guard.user.tenantId,
        sku: "EPATROL-RFID",
        name: "e-Patrolling Rugged NFC Kit",
        category: "HARDWARE",
        unitPrice: 6800,
        gstRate: 18,
        hsnCode: "8517",
        stockQty: 38,
        warehouse: "Delhi North",
      },
    ]);
  }

  const products = await Product.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: products });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Product",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Product = getProductModel(conn);

  const created = await Product.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    sku: parsed.data.sku.toUpperCase().trim(),
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

const AdjustStockSchema = z.object({
  id: z.string().min(1),
  deltaQty: z.number().int(),
});

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = AdjustStockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid stock adjustment" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Product",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Product = getProductModel(conn);

  const updated = await Product.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $inc: { stockQty: parsed.data.deltaQty } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
