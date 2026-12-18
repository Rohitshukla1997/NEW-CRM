import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getEmployeeSelfServiceWorkspace } from "@/lib/hrms/services/phase6.service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "read",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const data = await getEmployeeSelfServiceWorkspace(conn, guard.user);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load self-service workspace";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
