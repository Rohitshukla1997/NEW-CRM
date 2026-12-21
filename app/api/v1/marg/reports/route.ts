import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardMargRoute } from "@/lib/marg/guard";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargReportService, type MargReportType } from "@/lib/marg/report.service";

export async function GET(req: NextRequest) {
  try {
    const companyId = req.nextUrl.searchParams.get("companyId");
    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "list",
      permission: "accounts.voucher.view",
      companyId: companyId || undefined,
    });
    if (!guard.ok) return guard.response;
    const report = (req.nextUrl.searchParams.get("report") || "DAY_BOOK") as MargReportType;
    const fromStr = req.nextUrl.searchParams.get("from");
    const toStr = req.nextUrl.searchParams.get("to");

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

    const data = await MargReportService.generate(conn, {
      tenantId: guard.user.tenantId,
      companyId,
      report,
      from: fromStr ? new Date(fromStr) : undefined,
      to: toStr ? new Date(toStr) : undefined,
    });

    return NextResponse.json({ report, data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate report" },
      { status: 500 }
    );
  }
}
