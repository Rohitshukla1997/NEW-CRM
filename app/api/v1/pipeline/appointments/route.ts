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

const CreateAppointmentSchema = z.object({
  leadId: z.string().min(1, "Please select a lead"),
  meetingType: z.enum(["In-Person", "Virtual", "Call"]).default("In-Person"),
  meetingDate: z.string().min(1, "Meeting date is required"),
  appointmentTime: z.string().default("11:00"),
  agenda: z.string().max(300).optional().default(""),
  meetingLocation: z.string().max(200).optional().default(""),
  meetingLink: z.string().max(300).optional().default(""),
  notes: z.string().max(500).optional().default(""),
  quotationCode: z.string().max(80).optional().default(""),
});

const PatchAppointmentSchema = z.object({
  id: z.string().min(1),
  meetingType: z.enum(["In-Person", "Virtual", "Call"]).optional(),
  meetingDate: z.string().optional(),
  appointmentTime: z.string().optional(),
  agenda: z.string().max(300).optional(),
  meetingLocation: z.string().max(200).optional(),
  meetingLink: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
  status: z.enum(["Scheduled", "Rescheduled", "Cancelled", "Completed"]).optional(),
  outcome: z.enum(["PENDING", "YES", "NO", "MAYBE"]).optional(),
  quotationCode: z.string().max(80).optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const timelineLeadId = searchParams.get("timelineLeadId");

  const conn = await getCoreConnection();
  const CrmAppointment = getCrmAppointmentModel(conn);
  const CrmConfirmation = getCrmConfirmationModel(conn);
  const CrmLead = getCrmLeadModel(conn);
  const scope = await resolvePipelineScope(conn, guard.user);

  // 360° Lead Timeline endpoint
  if (timelineLeadId && Types.ObjectId.isValid(timelineLeadId)) {
    const [lead, appointments, confirmations] = await Promise.all([
      CrmLead.findOne({ _id: timelineLeadId, tenantId: guard.user.tenantId }).lean(),
      CrmAppointment.find({ leadId: timelineLeadId, tenantId: guard.user.tenantId })
        .sort({ meetingDate: 1 })
        .lean(),
      CrmConfirmation.find({ leadId: timelineLeadId, tenantId: guard.user.tenantId })
        .sort({ createdAt: 1 })
        .lean(),
    ]);
    return NextResponse.json({ data: { lead, appointments, confirmations } });
  }

  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "ALL").trim();
  const meetingType = (searchParams.get("meetingType") ?? "ALL").trim();
  const outcome = (searchParams.get("outcome") ?? "ALL").trim();

  const baseFilter = buildPipelineVisibilityFilter(scope);
  const filter: Record<string, unknown> = { ...baseFilter };
  if (status && status !== "ALL") filter.status = status;
  if (meetingType && meetingType !== "ALL") filter.meetingType = meetingType;
  if (outcome && outcome !== "ALL") filter.outcome = outcome;

  if (search) {
    const searchClauses = [
      { agenda: { $regex: search, $options: "i" } },
      { meetingLocation: { $regex: search, $options: "i" } },
      { assignedToName: { $regex: search, $options: "i" } },
      { quotationCode: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const [rows, total, statsAgg, leadsForDropdown] = await Promise.all([
    CrmAppointment.find(filter)
      .populate("leadId", "leadCode leadTitle name phone email status")
      .sort({ meetingDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CrmAppointment.countDocuments(filter),
    CrmAppointment.aggregate<{ _id: { status: string; outcome: string }; count: number }>([
      { $match: baseFilter },
      { $group: { _id: { status: "$status", outcome: "$outcome" }, count: { $sum: 1 } } },
    ]),
    CrmLead.find(buildPipelineVisibilityFilter(scope))
      .select("_id leadCode leadTitle name phone status")
      .sort({ createdAt: -1 })
      .limit(80)
      .lean(),
  ]);

  const stats = {
    total: 0,
    scheduled: 0,
    completed: 0,
    cancelled: 0,
    yes: 0,
    no: 0,
    maybe: 0,
  };
  for (const s of statsAgg) {
    stats.total += s.count;
    if (s._id.status === "Scheduled" || s._id.status === "Rescheduled") stats.scheduled += s.count;
    if (s._id.status === "Completed") stats.completed += s.count;
    if (s._id.status === "Cancelled") stats.cancelled += s.count;
    if (s._id.outcome === "YES") stats.yes += s.count;
    if (s._id.outcome === "NO") stats.no += s.count;
    if (s._id.outcome === "MAYBE") stats.maybe += s.count;
  }

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats,
    leads: leadsForDropdown.map((l) => ({
      id: String(l._id),
      leadCode: l.leadCode,
      leadTitle: l.leadTitle,
      name: l.name,
      phone: l.phone,
    })),
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const CrmAppointment = getCrmAppointmentModel(conn);
  const CrmLead = getCrmLeadModel(conn);

  if (body?.kind === "bulk_delete" && Array.isArray(body.ids)) {
    const validIds = (body.ids as string[])
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) {
      return NextResponse.json({ error: "No valid appointment IDs" }, { status: 400 });
    }
    const res = await CrmAppointment.deleteMany({
      _id: { $in: validIds },
      tenantId: new Types.ObjectId(guard.user.tenantId),
    });
    return NextResponse.json({ ok: true, deletedCount: res.deletedCount });
  }

  const parsed = CreateAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid appointment payload" },
      { status: 400 }
    );
  }

  if (!Types.ObjectId.isValid(parsed.data.leadId)) {
    return NextResponse.json({ error: "Invalid lead selected" }, { status: 400 });
  }

  const lead = await CrmLead.findOne({
    _id: parsed.data.leadId,
    tenantId: guard.user.tenantId,
  });
  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const scope = await resolvePipelineScope(conn, guard.user);

  const created = await CrmAppointment.create({
    tenantId: guard.user.tenantId,
    leadId: lead._id,
    clientId: lead.clientId,
    departmentHeadId:
      lead.departmentHeadId ??
      (scope.departmentHeadId ? new Types.ObjectId(scope.departmentHeadId) : null),
    orgUnitId: lead.orgUnitId ?? null,
    department: lead.department || guard.user.department || "SALES",
    assignedToId: guard.user.id,
    assignedToName: guard.user.name,
    createdById: guard.user.id,
    meetingType: parsed.data.meetingType,
    meetingDate: new Date(parsed.data.meetingDate),
    appointmentTime: parsed.data.appointmentTime,
    agenda: parsed.data.agenda.trim(),
    meetingLocation: parsed.data.meetingLocation.trim(),
    meetingLink: parsed.data.meetingLink.trim(),
    notes: parsed.data.notes.trim(),
    quotationCode: parsed.data.quotationCode.trim(),
    status: "Scheduled",
    outcome: "PENDING",
  });

  if (lead.status === "new") {
    lead.status = "in-progress";
    await lead.save();
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid appointment update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const CrmAppointment = getCrmAppointmentModel(conn);

  const updates: Record<string, unknown> = {};
  if (parsed.data.meetingType !== undefined) updates.meetingType = parsed.data.meetingType;
  if (parsed.data.meetingDate !== undefined) updates.meetingDate = new Date(parsed.data.meetingDate);
  if (parsed.data.appointmentTime !== undefined) updates.appointmentTime = parsed.data.appointmentTime;
  if (parsed.data.agenda !== undefined) updates.agenda = parsed.data.agenda.trim();
  if (parsed.data.meetingLocation !== undefined) updates.meetingLocation = parsed.data.meetingLocation.trim();
  if (parsed.data.meetingLink !== undefined) updates.meetingLink = parsed.data.meetingLink.trim();
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes.trim();
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.outcome !== undefined) updates.outcome = parsed.data.outcome;
  if (parsed.data.quotationCode !== undefined) updates.quotationCode = parsed.data.quotationCode.trim();

  const updated = await CrmAppointment.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  }

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid appointment id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const CrmAppointment = getCrmAppointmentModel(conn);
  const res = await CrmAppointment.deleteOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (res.deletedCount === 0) {
    return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
