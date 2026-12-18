import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CsvAttendanceImportSchema } from "@/lib/hrms/dto/attendance.dto";
import { importAttendanceRows } from "@/lib/hrms/services/attendance.service";

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = CsvAttendanceImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid CSV import payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const results = await importAttendanceRows(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;

    return NextResponse.json({
      succeeded,
      failed,
      results,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Import failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
