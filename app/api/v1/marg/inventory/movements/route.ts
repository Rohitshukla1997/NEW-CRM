import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargInventoryService } from "@/lib/marg/inventory.service";

const MovementSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ADJUST"),
    companyId: z.string().min(1),
    itemId: z.string().min(1),
    movementType: z.enum(["STOCK_ADJUSTMENT", "DAMAGE", "EXPIRY", "PHYSICAL_RECONCILIATION"]),
    direction: z.enum(["IN", "OUT"]),
    qty: z.number().positive(),
    rate: z.number().min(0).optional(),
    batchNo: z.string().optional(),
    warehouse: z.string().optional(),
    notes: z.string().optional(),
  }),
  z.object({
    action: z.literal("TRANSFER"),
    companyId: z.string().min(1),
    itemId: z.string().min(1),
    qty: z.number().positive(),
    fromWarehouse: z.string().min(1),
    toWarehouse: z.string().min(1),
    batchNo: z.string().optional(),
    notes: z.string().optional(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
    if (!guard.ok) return guard.response;

    const companyId = req.nextUrl.searchParams.get("companyId");
    const itemId = req.nextUrl.searchParams.get("itemId") || undefined;
    if (!companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const data = await MargInventoryService.getStockLedger(conn, guard.user.tenantId, companyId, itemId);
    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load stock movements" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
    if (!guard.ok) return guard.response;

    const parsed = MovementSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid movement" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: parsed.data.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    if (parsed.data.action === "TRANSFER") {
      const result = await MargInventoryService.transferStock(conn, {
        tenantId: guard.user.tenantId,
        companyId: parsed.data.companyId,
        itemId: parsed.data.itemId,
        qty: parsed.data.qty,
        fromWarehouse: parsed.data.fromWarehouse,
        toWarehouse: parsed.data.toWarehouse,
        batchNo: parsed.data.batchNo,
        notes: parsed.data.notes,
        createdById: guard.user.id,
      });
      return NextResponse.json({ data: result }, { status: 201 });
    }

    const result = await MargInventoryService.adjustStock(conn, {
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      itemId: parsed.data.itemId,
      movementType: parsed.data.movementType,
      direction: parsed.data.direction,
      qty: parsed.data.qty,
      rate: parsed.data.rate,
      batchNo: parsed.data.batchNo,
      warehouse: parsed.data.warehouse,
      notes: parsed.data.notes,
      createdById: guard.user.id,
    });

    return NextResponse.json({ data: result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record stock movement" },
      { status: 400 }
    );
  }
}
