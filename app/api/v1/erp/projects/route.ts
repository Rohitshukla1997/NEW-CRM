import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpProjectModel, getErpTimesheetModel } from "@/models/ErpSuite";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Project = getErpProjectModel(conn);
  const Timesheet = getErpTimesheetModel(conn);

  const [projects, timesheets] = await Promise.all([
    Project.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    Timesheet.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);

  return NextResponse.json({ projects, timesheets });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();

  if (body.kind === "TIMESHEET") {
    const Timesheet = getErpTimesheetModel(conn);
    const ts = await Timesheet.create({
      tenantId: guard.user.tenantId,
      projectName: body.projectName,
      employeeName: body.employeeName || guard.user.name,
      taskTitle: body.taskTitle,
      hours: Number(body.hours || 1),
      isBillable: body.isBillable !== false,
      hourlyRate: Number(body.hourlyRate || 1000),
      status: "APPROVED",
    });
    return NextResponse.json({ data: ts }, { status: 201 });
  }

  const Project = getErpProjectModel(conn);
  const count = await Project.countDocuments({ tenantId: guard.user.tenantId });
  const proj = await Project.create({
    tenantId: guard.user.tenantId,
    code: `PRJ-${1001 + count}`,
    name: body.name,
    customerName: body.customerName || "",
    budget: Number(body.budget || 0),
    actualCost: Number(body.actualCost || 0),
    billedAmount: Number(body.billedAmount || 0),
    progressPct: Number(body.progressPct || 0),
    status: body.status || "IN_PROGRESS",
  });

  return NextResponse.json({ data: proj }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Deal", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Project = getErpProjectModel(conn);
  const updated = await Project.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { progressPct: body.progressPct, status: body.status } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
