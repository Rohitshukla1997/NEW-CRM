import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateDocumentSchema } from "@/lib/hrms/dto/employee.dto";
import { assertCanManageTarget, resolveHrmsScope } from "@/lib/hrms/scope";
import {
  getEmployeeDocumentModel,
  getHrmsEmployeeModel,
} from "@/models/hrms/Employee";
import { getAuditEventModel } from "@/models/AuditEvent";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "read",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const EmployeeDocument = getEmployeeDocumentModel(conn);

    const profile = await HrmsEmployee.findOne({
      _id: id,
      tenantId: guard.user.tenantId,
      isDeleted: false,
    }).lean();

    if (!profile) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const scope = await resolveHrmsScope(conn, guard.user, "Employee", "read");
    const targetCheck = assertCanManageTarget(scope, String(profile.userId), true);
    if (!targetCheck.ok) {
      return NextResponse.json(
        { error: targetCheck.reason },
        { status: targetCheck.status }
      );
    }

    const documents = await EmployeeDocument.find({
      tenantId: guard.user.tenantId,
      employeeProfileId: profile._id,
    })
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ documents });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load documents";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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
    const parsed = CreateDocumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid document payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const EmployeeDocument = getEmployeeDocumentModel(conn);
    const AuditEvent = getAuditEventModel(conn);

    const profile = await HrmsEmployee.findOne({
      _id: id,
      tenantId: guard.user.tenantId,
      isDeleted: false,
    }).lean();

    if (!profile) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const scope = await resolveHrmsScope(conn, guard.user, "Employee", "update");
    const targetCheck = assertCanManageTarget(scope, String(profile.userId), false);
    if (!targetCheck.ok) {
      return NextResponse.json(
        { error: targetCheck.reason },
        { status: targetCheck.status }
      );
    }

    const doc = await EmployeeDocument.create({
      tenantId: guard.user.tenantId,
      employeeProfileId: profile._id,
      title: parsed.data.title,
      category: parsed.data.category,
      fileUrl: parsed.data.fileUrl,
      uploadedBy: guard.user.id,
    });

    await AuditEvent.create({
      tenantId: guard.user.tenantId,
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      action: "update",
      resourceType: "EmployeeDocument",
      resourceId: String(doc._id),
      decision: "ALLOW",
      reason: `Added ${parsed.data.category} document "${parsed.data.title}" for ${profile.employeeId}`,
      correlationId: guard.correlationId,
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload document metadata";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "delete",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const { searchParams } = new URL(req.url);
    const docId = searchParams.get("docId")?.trim();
    if (!docId) {
      return NextResponse.json({ error: "docId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const EmployeeDocument = getEmployeeDocumentModel(conn);
    const AuditEvent = getAuditEventModel(conn);

    const profile = await HrmsEmployee.findOne({
      _id: id,
      tenantId: guard.user.tenantId,
      isDeleted: false,
    }).lean();

    if (!profile) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const scope = await resolveHrmsScope(conn, guard.user, "Employee", "delete");
    const targetCheck = assertCanManageTarget(scope, String(profile.userId), false);
    if (!targetCheck.ok) {
      return NextResponse.json(
        { error: targetCheck.reason },
        { status: targetCheck.status }
      );
    }

    const removed = await EmployeeDocument.findOneAndDelete({
      _id: docId,
      tenantId: guard.user.tenantId,
      employeeProfileId: profile._id,
    }).lean();

    if (!removed) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    await AuditEvent.create({
      tenantId: guard.user.tenantId,
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      action: "delete",
      resourceType: "EmployeeDocument",
      resourceId: docId,
      decision: "ALLOW",
      reason: `Removed document "${removed.title}" from ${profile.employeeId}`,
      correlationId: guard.correlationId,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete document";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
