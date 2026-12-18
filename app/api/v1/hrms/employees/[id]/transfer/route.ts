import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { TransferEmployeeSchema } from "@/lib/hrms/dto/employee.dto";
import { transferOrPromoteEmployee } from "@/lib/hrms/services/employee.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "update",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = TransferEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid transfer payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const updated = await transferOrPromoteEmployee(
      conn,
      guard.user,
      guard.correlationId,
      id,
      parsed.data
    );

    return NextResponse.json({
      employee: updated,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process employee transfer";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("policy")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    console.error("HRMS Employee transfer POST error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
