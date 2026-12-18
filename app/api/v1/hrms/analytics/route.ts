import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getScopedHrAnalytics } from "@/lib/hrms/services/phase6.service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const { searchParams } = new URL(req.url);
    const organizationName = searchParams.get("organizationName")?.trim() || "ALL";
    const orgUnitId = searchParams.get("orgUnitId")?.trim() || "ALL";

    const analytics = await getScopedHrAnalytics(conn, guard.user, {
      organizationName,
      orgUnitId,
    });
    return NextResponse.json(analytics);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load HR analytics";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
