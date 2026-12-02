import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getExecutiveDashboardData } from "@/lib/dashboards/executive-service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "ExecutiveDashboard",
    action: "read",
  });
  if (!guard.ok) return guard.response;

  const data = await getExecutiveDashboardData(guard.user.tenantId);
  return NextResponse.json({ data, correlationId: guard.correlationId });
}
