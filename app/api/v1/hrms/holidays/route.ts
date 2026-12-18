import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateHolidaySchema } from "@/lib/hrms/dto/leave-holiday.dto";
import {
  createHoliday,
  publishHolidayAndSyncAttendance,
} from "@/lib/hrms/services/leave-holiday.service";
import { getHolidayModel } from "@/models/hrms/LeaveHoliday";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Holiday",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const Holiday = getHolidayModel(conn);
    const { searchParams } = new URL(req.url);
    const year = Number(searchParams.get("year") ?? new Date().getFullYear());

    const holidays = await Holiday.find({
      tenantId: guard.user.tenantId,
      year,
    })
      .sort({ holidayDate: 1 })
      .lean();

    return NextResponse.json({ holidays, year });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load holidays";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Holiday",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L4 HR/executives can manage holidays" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const conn = await getCoreConnection();

    if (body?.action === "duplicate_year") {
      const sourceYear = Number(body.sourceYear);
      const targetYear = Number(body.targetYear);
      if (!sourceYear || !targetYear || sourceYear === targetYear) {
        return NextResponse.json({ error: "Invalid source/target year" }, { status: 400 });
      }
      const Holiday = getHolidayModel(conn);
      const existing = await Holiday.find({
        tenantId: guard.user.tenantId,
        year: sourceYear,
      }).lean();

      let createdCount = 0;
      for (const h of existing) {
        const newDate = `${targetYear}${h.holidayDate.slice(4)}`;
        try {
          await createHoliday(conn, guard.user, guard.correlationId, {
            name: h.name,
            holidayDate: newDate,
            holidayType: h.holidayType,
            description: h.description ?? "",
            scopeType: h.scopeType,
            organizationName: h.organizationName ?? "",
            orgUnitId: h.orgUnitId ? String(h.orgUnitId) : null,
            branch: h.branch ?? "",
            isPaidHoliday: h.isPaidHoliday,
            isOptional: h.isOptional,
          });
          createdCount++;
        } catch {
          // Skip duplicate conflicts
        }
      }
      return NextResponse.json({ createdCount }, { status: 201 });
    }

    const parsed = CreateHolidaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid holiday payload" },
        { status: 400 }
      );
    }

    const holiday = await createHoliday(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ holiday }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create holiday";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Holiday",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const holidayId = String(body?.holidayId ?? "");
    if (!holidayId) {
      return NextResponse.json({ error: "holidayId is required" }, { status: 400 });
    }
    const conn = await getCoreConnection();
    const result = await publishHolidayAndSyncAttendance(
      conn,
      guard.user,
      guard.correlationId,
      holidayId
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to publish holiday";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Holiday",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    const conn = await getCoreConnection();
    const Holiday = getHolidayModel(conn);
    await Holiday.deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
