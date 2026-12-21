import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargInventoryService } from "@/lib/marg/inventory.service";

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
    if (!guard.ok) return guard.response;

    const companyId = req.nextUrl.searchParams.get("companyId");
    if (!companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const itemId = req.nextUrl.searchParams.get("itemId") || undefined;
    const expiringDaysParam = req.nextUrl.searchParams.get("expiringDays");
    const expiringDays = expiringDaysParam ? Number(expiringDaysParam) : undefined;

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const data = await MargInventoryService.getStockBatches(conn, guard.user.tenantId, companyId, {
      itemId,
      expiringDays: Number.isFinite(expiringDays) ? expiringDays : undefined,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load stock batches" },
      { status: 500 }
    );
  }
}
