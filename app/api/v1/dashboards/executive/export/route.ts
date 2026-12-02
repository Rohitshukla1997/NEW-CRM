import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getExecutiveDashboardData } from "@/lib/dashboards/executive-service";

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "ExecutiveDashboard",
    action: "export",
  });
  if (!guard.ok) return guard.response;

  const data = await getExecutiveDashboardData(guard.user.tenantId);
  return NextResponse.json({
    ok: true,
    exportedBy: guard.user.name,
    exportedAt: new Date().toISOString(),
    correlationId: guard.correlationId,
    data,
  });
}
