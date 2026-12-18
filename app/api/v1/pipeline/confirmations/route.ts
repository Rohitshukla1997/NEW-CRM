import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getCrmAppointmentModel,
  getCrmConfirmationModel,
  getCrmLeadModel,
} from "@/models/CrmPipeline";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildPipelineVisibilityFilter,
  resolvePipelineScope,
} from "@/lib/crm/pipeline-scope";

const CreateConfirmationSchema = z.object({
  appointmentId: z.string().min(1, "Appointment is required"),
  clientConfirmation: z.enum(["YES", "NO", "MAYBE"]).default("YES"),
  installationDate: z.string().optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  deliveryAddress: z.string().max(300).optional().default(""),
  technicianName: z.string().max(120).optional().default(""),
  clientFeedback: z.string().max(500).optional().default(""),
  quotationCode: z.string().max(80).optional().default(""),
});

const PatchConfirmationSchema = CreateConfirmationSchema.partial().extend({
  id: z.string().min(1),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const outcome = (searchParams.get("outcome") ?? "ALL").trim();
  const fromDate = searchParams.get("from");
  const toDate = searchParams.get("to");

  const conn = await getCoreConnection();
  const CrmConfirmation = getCrmConfirmationModel(conn);
  const CrmAppointment = getCrmAppointmentModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  const baseFilter = buildPipelineVisibilityFilter(scope);
  const filter: Record<string, unknown> = { ...baseFilter };

  if (outcome && outcome !== "ALL") {
    filter.clientConfirmation = outcome;
  }
  if (fromDate || toDate) {
    const range: Record<string, Date> = {};
    if (fromDate) range.$gte = new Date(fromDate);
    if (toDate) range.$lte = new Date(`${toDate}T23:59:59.999Z`);
    filter.installationDate = range;
  }
  if (search) {
    const searchClauses = [
      { technicianName: { $regex: search, $options: "i" } },
      { deliveryAddress: { $regex: search, $options: "i" } },
      { quotationCode: { $regex: search, $options: "i" } },
      { clientFeedback: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const [rows, total, statsAgg, appointments] = await Promise.all([
    CrmConfirmation.find(filter)
      .populate("leadId", "leadCode leadTitle name phone email")
      .populate("appointmentId", "meetingType meetingDate appointmentTime")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CrmConfirmation.countDocuments(filter),
    CrmConfirmation.aggregate<{ _id: string; count: number }>([
      { $match: baseFilter },
      { $group: { _id: "$clientConfirmation", count: { $sum: 1 } } },
    ]),
    CrmAppointment.find(buildPipelineVisibilityFilter(scope))
      .populate("leadId", "leadCode leadTitle name phone")
      .sort({ meetingDate: -1 })
      .limit(60)
      .lean(),
  ]);

  const byOutcome = new Map(statsAgg.map((s) => [s._id, s.count]));
  const stats = {
    total: statsAgg.reduce((a, b) => a + b.count, 0),
    yes: byOutcome.get("YES") ?? 0,
    no: byOutcome.get("NO") ?? 0,
    maybe: byOutcome.get("MAYBE") ?? 0,
  };

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats,
    appointments: appointments.map((a) => ({
      id: String(a._id),
      meetingDate: a.meetingDate,
      meetingType: a.meetingType,
      lead: a.leadId,
    })),
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const CrmConfirmation = getCrmConfirmationModel(conn);
  const CrmAppointment = getCrmAppointmentModel(conn);
  const CrmLead = getCrmLeadModel(conn);

  if (body?.kind === "bulk_delete" && Array.isArray(body.ids)) {
    const validIds = (body.ids as string[])
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) {
      return NextResponse.json({ error: "No valid confirmation IDs" }, { status: 400 });
    }
    const res = await CrmConfirmation.deleteMany({
      _id: { $in: validIds },
      tenantId: new Types.ObjectId(guard.user.tenantId),
    });
    return NextResponse.json({ ok: true, deletedCount: res.deletedCount });
  }

  const parsed = CreateConfirmationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid confirmation payload" },
      { status: 400 }
    );
  }

  if (!Types.ObjectId.isValid(parsed.data.appointmentId)) {
    return NextResponse.json({ error: "Invalid appointment selected" }, { status: 400 });
  }

  const appointment = await CrmAppointment.findOne({
    _id: parsed.data.appointmentId,
    tenantId: guard.user.tenantId,
  });
  if (!appointment) {
    return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  }

  const created = await CrmConfirmation.create({
    tenantId: guard.user.tenantId,
    appointmentId: appointment._id,
    leadId: appointment.leadId,
    clientId: appointment.clientId,
    departmentHeadId: appointment.departmentHeadId ?? null,
    orgUnitId: appointment.orgUnitId ?? null,
    department: appointment.department || guard.user.department || "SALES",
    createdById: guard.user.id,
    clientConfirmation: parsed.data.clientConfirmation,
    installationDate: parsed.data.installationDate
      ? new Date(parsed.data.installationDate)
      : null,
    followUpDate: parsed.data.followUpDate
      ? new Date(parsed.data.followUpDate)
      : null,
    deliveryAddress: parsed.data.deliveryAddress.trim(),
    technicianName: parsed.data.technicianName.trim(),
    clientFeedback: parsed.data.clientFeedback.trim(),
    quotationCode: parsed.data.quotationCode.trim() || appointment.quotationCode || "",
  });

  // Sync outcome back to Appointment & Lead status
  appointment.outcome = parsed.data.clientConfirmation;
  appointment.status = "Completed";
  appointment.confirmationId = created._id;
  if (created.quotationCode) appointment.quotationCode = created.quotationCode;
  await appointment.save();

  const nextLeadStatus =
    parsed.data.clientConfirmation === "YES"
      ? "completed"
      : parsed.data.clientConfirmation === "NO"
        ? "rejected"
        : "interested";
  await CrmLead.updateOne(
    { _id: appointment.leadId, tenantId: guard.user.tenantId },
    { $set: { status: nextLeadStatus } }
  );

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchConfirmationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid confirmation update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const CrmConfirmation = getCrmConfirmationModel(conn);
  const CrmAppointment = getCrmAppointmentModel(conn);
  const CrmLead = getCrmLeadModel(conn);

  const updates: Record<string, unknown> = {};
  if (parsed.data.clientConfirmation !== undefined) {
    updates.clientConfirmation = parsed.data.clientConfirmation;
  }
  if (parsed.data.installationDate !== undefined) {
    updates.installationDate = parsed.data.installationDate
      ? new Date(parsed.data.installationDate)
      : null;
  }
  if (parsed.data.followUpDate !== undefined) {
    updates.followUpDate = parsed.data.followUpDate
      ? new Date(parsed.data.followUpDate)
      : null;
  }
  if (parsed.data.deliveryAddress !== undefined) {
    updates.deliveryAddress = parsed.data.deliveryAddress.trim();
  }
  if (parsed.data.technicianName !== undefined) {
    updates.technicianName = parsed.data.technicianName.trim();
  }
  if (parsed.data.clientFeedback !== undefined) {
    updates.clientFeedback = parsed.data.clientFeedback.trim();
  }
  if (parsed.data.quotationCode !== undefined) {
    updates.quotationCode = parsed.data.quotationCode.trim();
  }

  const updated = await CrmConfirmation.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Confirmation not found" }, { status: 404 });
  }

  if (parsed.data.clientConfirmation) {
    await CrmAppointment.updateOne(
      { _id: updated.appointmentId, tenantId: guard.user.tenantId },
      { $set: { outcome: parsed.data.clientConfirmation } }
    );
    const nextLeadStatus =
      parsed.data.clientConfirmation === "YES"
        ? "completed"
        : parsed.data.clientConfirmation === "NO"
          ? "rejected"
          : "interested";
    await CrmLead.updateOne(
      { _id: updated.leadId, tenantId: guard.user.tenantId },
      { $set: { status: nextLeadStatus } }
    );
  }

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid confirmation id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const CrmConfirmation = getCrmConfirmationModel(conn);
  const res = await CrmConfirmation.deleteOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (res.deletedCount === 0) {
    return NextResponse.json({ error: "Confirmation not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
