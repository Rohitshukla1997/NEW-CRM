import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getAttendanceModel,
  getEmployeeModel,
  getLeaveRequestModel,
  getPayRunModel,
} from "@/models/Phase3";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

const HrPostSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("attendance"),
    mode: z.enum(["BIOMETRIC", "GEOFENCE", "FACE_AUTH"]).default("GEOFENCE"),
  }),
  z.object({
    kind: z.literal("leave"),
    leaveType: z.enum(["CASUAL", "SICK", "EARNED"]).default("CASUAL"),
    fromDate: z.string().min(8),
    toDate: z.string().min(8),
    reason: z.string().default("Personal"),
  }),
  z.object({
    kind: z.literal("payrun"),
    month: z.string().min(7),
  }),
]);

const PatchLeaveSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["APPROVED", "REJECTED"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Employee = getEmployeeModel(conn);
  const Attendance = getAttendanceModel(conn);
  const LeaveRequest = getLeaveRequestModel(conn);
  const PayRun = getPayRunModel(conn);
  const User = getUserModel(conn);

  const empCount = await Employee.countDocuments({ tenantId: guard.user.tenantId });
  if (empCount === 0) {
    const users = await User.find({ tenantId: guard.user.tenantId }).lean();
    if (users.length > 0) {
      await Employee.insertMany(
        users.map((u, idx) => ({
          tenantId: guard.user.tenantId,
          empCode: `EMP-${101 + idx}`,
          name: u.name,
          email: u.email,
          department: u.department,
          designation: u.roleTitle,
          baseSalary: 45000 + (8 - u.hierarchyLevel) * 15000,
          status: "ACTIVE",
        }))
      );
    }
  }

  const [employees, attendance, leaves, payRuns] = await Promise.all([
    Employee.find({ tenantId: guard.user.tenantId }).sort({ empCode: 1 }).lean(),
    Attendance.find({ tenantId: guard.user.tenantId })
      .sort({ punchedAt: -1 })
      .limit(20)
      .lean(),
    LeaveRequest.find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .lean(),
    PayRun.find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
  ]);

  const canViewAllSalaries =
    guard.user.tier === "SUPERADMIN" ||
    guard.user.department === "HR_ADMIN" ||
    guard.user.department === "FINANCE";

  const maskedEmployees = employees.map((e) => ({
    ...e,
    baseSalary:
      canViewAllSalaries || e.email === guard.user.email
        ? e.baseSalary
        : "***MASKED***",
  }));

  return NextResponse.json({
    data: { employees: maskedEmployees, attendance, leaves, payRuns },
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = HrPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid HR request" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType:
      parsed.data.kind === "attendance"
        ? "Attendance"
        : parsed.data.kind === "payrun"
          ? "Payroll"
          : "LeaveRequest",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();

  if (parsed.data.kind === "attendance") {
    const Attendance = getAttendanceModel(conn);
    const created = await Attendance.create({
      tenantId: guard.user.tenantId,
      employeeEmail: guard.user.email,
      employeeName: guard.user.name,
      date: new Date().toISOString().slice(0, 10),
      mode: parsed.data.mode,
      status: "PRESENT",
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  if (parsed.data.kind === "payrun") {
    if (
      guard.user.tier !== "SUPERADMIN" &&
      guard.user.department !== "HR_ADMIN" &&
      guard.user.department !== "FINANCE"
    ) {
      return NextResponse.json(
        { error: "Forbidden", reason: "Only HR, Finance, or SuperAdmin can run payroll" },
        { status: 403 }
      );
    }
    const Employee = getEmployeeModel(conn);
    const PayRun = getPayRunModel(conn);
    const emps = await Employee.find({
      tenantId: guard.user.tenantId,
      status: "ACTIVE",
    }).lean();
    const grossTotal = emps.reduce((s, e) => s + e.baseSalary, 0);
    const netTotal = Math.round(grossTotal * 0.88);
    const created = await PayRun.create({
      tenantId: guard.user.tenantId,
      month: parsed.data.month,
      employeeCount: emps.length,
      grossTotal,
      netTotal,
      status: "LOCKED",
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  const LeaveRequest = getLeaveRequestModel(conn);
  const created = await LeaveRequest.create({
    tenantId: guard.user.tenantId,
    employeeEmail: guard.user.email,
    employeeName: guard.user.name,
    leaveType: parsed.data.leaveType,
    fromDate: parsed.data.fromDate,
    toDate: parsed.data.toDate,
    reason: parsed.data.reason,
    status: "PENDING",
    createdBy: guard.user.id,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchLeaveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid leave update" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const LeaveRequest = getLeaveRequestModel(conn);
  const existing = await LeaveRequest.findById(parsed.data.id).lean();
  if (!existing) {
    return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "LeaveRequest",
    action: "approve",
    resourceId: parsed.data.id,
    createdById: existing.createdBy ? String(existing.createdBy) : undefined,
  });
  if (!guard.ok) return guard.response;

  const updated = await LeaveRequest.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
