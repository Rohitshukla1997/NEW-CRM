import { getCoreConnection } from "@/lib/db/mongoose";
import { getLeadModel, type ILead, type LeadStage } from "@/models/Lead";
import { getNumberSequenceModel } from "@/models/MasterSetting";
import { INITIAL_CRM_LEADS } from "@/lib/crm-data";

export interface CreateLeadInput {
  tenantId: string;
  name: string;
  company: string;
  email: string;
  phone?: string;
  value?: number;
  status?: LeadStage;
  source?: string;
  metaLeadId?: string;
  ownerName?: string;
  createdBy?: string;
}

export async function seedInitialLeadsIfEmpty(tenantId: string) {
  const conn = await getCoreConnection();
  const Lead = getLeadModel(conn);
  const count = await Lead.countDocuments({ tenantId });
  if (count > 0) return;

  const docs = INITIAL_CRM_LEADS.map((l) => ({
    tenantId,
    leadCode: l.id,
    name: l.name,
    company: l.company,
    email: l.email,
    phone: l.phone,
    value: l.value,
    status: l.status,
    source: l.source,
    score: l.value >= 50000 ? 88 : l.value >= 30000 ? 72 : 55,
    slaDueAt: new Date(Date.now() + 4 * 3600 * 1000),
    ownerName: l.owner,
    createdAt: new Date(l.createdAt + "T10:00:00Z"),
  }));

  await Lead.insertMany(docs);
}

export async function createOrDeduplicateLead(input: CreateLeadInput): Promise<{
  lead: ILead;
  deduplicated: boolean;
}> {
  const conn = await getCoreConnection();
  const Lead = getLeadModel(conn);
  const NumberSequence = getNumberSequenceModel(conn);

  const orConditions: Record<string, unknown>[] = [
    { email: input.email.toLowerCase().trim() },
  ];
  if (input.metaLeadId) {
    orConditions.push({ metaLeadId: input.metaLeadId });
  }
  if (input.phone && input.phone.trim().length >= 7) {
    orConditions.push({ phone: input.phone.trim() });
  }

  const existing = await Lead.findOne({
    tenantId: input.tenantId,
    $or: orConditions,
  });

  if (existing) {
    return { lead: existing, deduplicated: true };
  }

  const seq = await NumberSequence.findOneAndUpdate(
    { tenantId: input.tenantId, docType: "LEAD" },
    {
      $inc: { nextNumber: 1 },
      $setOnInsert: { prefix: "LD-", padding: 4 },
    },
    { upsert: true, returnDocument: "after" }
  );

  const leadCode = `${seq.prefix}${String(seq.nextNumber).padStart(seq.padding, "0")}`;
  const value = Math.max(0, input.value ?? 0);
  const score = Math.min(
    100,
    40 + (value >= 50000 ? 35 : value >= 20000 ? 20 : 10) + (input.phone ? 15 : 0)
  );

  const created = await Lead.create({
    tenantId: input.tenantId,
    leadCode,
    name: input.name.trim(),
    company: input.company.trim(),
    email: input.email.toLowerCase().trim(),
    phone: input.phone?.trim() ?? "",
    value,
    status: input.status ?? "New",
    source: input.source ?? "Manual Entry",
    score,
    metaLeadId: input.metaLeadId,
    slaDueAt: new Date(Date.now() + 4 * 3600 * 1000),
    ownerName: input.ownerName ?? "Admin User",
    createdBy: input.createdBy ?? null,
  });

  return { lead: created, deduplicated: false };
}
