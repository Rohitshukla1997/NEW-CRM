import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { Types, type Connection } from "mongoose";
import { getUserModel } from "@/models/User";
import { getCrmClientModel, getCrmLeadModel, type PipelineLeadSource } from "@/models/CrmPipeline";
import { collectSubordinateIds } from "@/lib/hrms/scope";
import type { SessionUser } from "@/types/auth.types";

export interface PipelineActorScope {
  actor: SessionUser;
  isOversight: boolean; // L0-L3
  isL4DeptHead: boolean;
  departmentHeadId: string | null;
  visibleUserIds: Set<string>;
}

/**
 * Resolves strict CRM pipeline scope for L0-L7.
 * Each Level 4 (DEPARTMENT_HEAD) user has isolated data under their departmentHeadId.
 */
export async function resolvePipelineScope(
  conn: Connection,
  actor: SessionUser
): Promise<PipelineActorScope> {
  const actorLevel = actor.hierarchyLevel ?? 7;
  const User = getUserModel(conn);

  const users = (await User.find({ tenantId: actor.tenantId, isActive: true })
    .select("_id name email tier hierarchyLevel department orgUnitId orgUnitName managerId")
    .lean()) as Array<{
    _id: unknown;
    name: string;
    email: string;
    tier: string;
    hierarchyLevel: number;
    department: string;
    orgUnitId?: unknown;
    orgUnitName?: string;
    managerId?: unknown;
  }>;

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const subordinateIds = collectSubordinateIds(actor.id, users);
  const visibleUserIds = new Set<string>([actor.id, ...subordinateIds]);

  // Walk up manager chain to find nearest L4 Department Head
  let departmentHeadId: string | null = actorLevel === 4 ? actor.id : null;
  if (!departmentHeadId && actorLevel > 4) {
    let currId: string | null = actor.id;
    const visited = new Set<string>();
    while (currId && !visited.has(currId)) {
      visited.add(currId);
      const u = userMap.get(currId);
      if (!u) break;
      if (u.hierarchyLevel === 4) {
        departmentHeadId = String(u._id);
        break;
      }
      currId = u.managerId ? String(u.managerId) : null;
    }
  }

  return {
    actor,
    isOversight: actorLevel <= 3,
    isL4DeptHead: actorLevel === 4,
    departmentHeadId,
    visibleUserIds,
  };
}

/**
 * Builds a MongoDB filter enforcing L4 isolation and L5-L7 downward visibility.
 */
export function buildPipelineVisibilityFilter(scope: PipelineActorScope): Record<string, unknown> {
  const base: Record<string, unknown> = {
    tenantId: new Types.ObjectId(scope.actor.tenantId),
  };

  if (scope.isOversight) {
    return base;
  }

  const visibleObjIds = Array.from(scope.visibleUserIds)
    .filter((id) => Types.ObjectId.isValid(id))
    .map((id) => new Types.ObjectId(id));

  if (scope.isL4DeptHead) {
    base.$or = [
      { departmentHeadId: new Types.ObjectId(scope.actor.id) },
      { createdById: { $in: visibleObjIds } },
    ];
    return base;
  }

  // L5-L7: strictly own/subordinate records inside their L4 branch
  base.$or = [
    { createdById: { $in: visibleObjIds } },
    { salesmanId: { $in: visibleObjIds } },
    { supervisorId: { $in: visibleObjIds } },
    { assignedToId: { $in: visibleObjIds } },
  ];
  return base;
}

export function normalizePhone(raw: string): string {
  return raw.replace(/\.0$/, "").replace(/[\s\-()]/g, "").trim();
}

/**
 * Deduplicates Client by phone (then email) within L4 scope, and creates a Lead.
 */
export async function upsertClientAndCreateLead(
  conn: Connection,
  params: {
    tenantId: string;
    departmentHeadId?: string | null;
    orgUnitId?: string | null;
    department?: string;
    createdById?: string | null;
    createdByRole?: string;
    clientName: string;
    leadTitle: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    shopName?: string;
    notes?: string;
    source?: PipelineLeadSource;
    leadFrom?: string;
    value?: number;
    isTestLead?: boolean;
    customData?: Record<string, unknown>;
  }
) {
  const CrmClient = getCrmClientModel(conn);
  const CrmLead = getCrmLeadModel(conn);

  const tenantObjId = new Types.ObjectId(params.tenantId);
  const deptHeadObjId =
    params.departmentHeadId && Types.ObjectId.isValid(params.departmentHeadId)
      ? new Types.ObjectId(params.departmentHeadId)
      : null;
  const cleanPhone = normalizePhone(params.phone ?? "");
  const cleanEmail = (params.email ?? "").trim().toLowerCase();

  let client = null;
  if (cleanPhone) {
    client = await CrmClient.findOne({
      tenantId: tenantObjId,
      departmentHeadId: deptHeadObjId,
      phone: cleanPhone,
    });
  }
  if (!client && cleanEmail) {
    client = await CrmClient.findOne({
      tenantId: tenantObjId,
      departmentHeadId: deptHeadObjId,
      email: cleanEmail,
    });
  }

  if (!client) {
    client = await CrmClient.create({
      tenantId: tenantObjId,
      departmentHeadId: deptHeadObjId,
      orgUnitId:
        params.orgUnitId && Types.ObjectId.isValid(params.orgUnitId)
          ? new Types.ObjectId(params.orgUnitId)
          : null,
      department: params.department || "SALES",
      createdById:
        params.createdById && Types.ObjectId.isValid(params.createdById)
          ? new Types.ObjectId(params.createdById)
          : null,
      clientName: params.clientName.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      address: params.address?.trim() ?? "",
      city: params.city?.trim() ?? "",
      state: params.state?.trim() ?? "",
      companyName: params.shopName?.trim() ?? "",
      notes: params.notes?.trim() ?? "",
    });
  }

  const count = await CrmLead.countDocuments({ tenantId: tenantObjId });
  const leadCode = `LD-${1001 + count + Math.floor(Math.random() * 90)}`;

  const lead = await CrmLead.create({
    tenantId: tenantObjId,
    clientId: client._id,
    departmentHeadId: deptHeadObjId,
    orgUnitId: client.orgUnitId ?? null,
    department: params.department || client.department || "SALES",
    createdById:
      params.createdById && Types.ObjectId.isValid(params.createdById)
        ? new Types.ObjectId(params.createdById)
        : null,
    createdByRole: params.createdByRole || "STAFF",
    leadCode,
    leadTitle: params.leadTitle.trim(),
    name: params.clientName.trim(),
    shopName: params.shopName?.trim() ?? "",
    phone: cleanPhone,
    email: cleanEmail,
    city: params.city?.trim() ?? "",
    state: params.state?.trim() ?? "",
    notes: params.notes?.trim() ?? "",
    source: params.source ?? "manual",
    leadFrom: params.leadFrom ?? "Direct",
    status: "new",
    value: params.value ?? 0,
    isTestLead: Boolean(params.isTestLead),
    customData: params.customData ?? {},
  });

  return { client, lead };
}

function getEncryptionKey(): Buffer {
  const secret = process.env.AUTH_SECRET || "novacrm-l4-social-encryption-key-32c";
  return scryptSync(secret, "novacrm-salt", 32);
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(cipherText: string): string {
  if (!cipherText || !cipherText.includes(":")) return "";
  try {
    const [ivHex, dataHex] = cipherText.split(":");
    const decipher = createDecipheriv(
      "aes-256-cbc",
      getEncryptionKey(),
      Buffer.from(ivHex, "hex")
    );
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}
