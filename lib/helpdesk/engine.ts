import type { Connection, Types } from "mongoose";
import {
  getHelpdeskAssignmentRuleModel,
  getHelpdeskConfigModel,
  getHelpdeskKbArticleModel,
  getHelpdeskSavedReplyModel,
  getHelpdeskSlaPolicyModel,
  getHelpdeskTicketModel,
  type TicketPriority,
} from "@/models/Helpdesk";

export async function ensureHelpdeskDefaults(conn: Connection, tenantId: Types.ObjectId | string) {
  const Config = getHelpdeskConfigModel(conn);
  const Sla = getHelpdeskSlaPolicyModel(conn);
  const SavedReply = getHelpdeskSavedReplyModel(conn);
  const Kb = getHelpdeskKbArticleModel(conn);

  const existingConfig = await Config.findOne({ tenantId }).lean();
  if (!existingConfig) {
    await Config.create({
      tenantId,
      supportEmail: "support@novacrm.io",
      emailToTicketEnabled: true,
      autoAcknowledgeEmail: true,
      customFields: [
        { key: "shipmentId", label: "Shipment ID", type: "text", required: false },
        { key: "moduleArea", label: "Product Module", type: "select", options: ["Billing", "Logistics", "Hardware", "Account"], required: false },
        { key: "issueType", label: "Issue Type", type: "select", options: ["Delay", "Damaged", "Invoice Error", "Access Issue", "Bug"], required: false },
      ],
      fieldDependencies: [
        { parentField: "moduleArea", parentValue: "Logistics", childField: "issueType", allowedOptions: ["Delay", "Damaged"] },
        { parentField: "moduleArea", parentValue: "Billing", childField: "issueType", allowedOptions: ["Invoice Error"] },
        { parentField: "moduleArea", parentValue: "Account", childField: "issueType", allowedOptions: ["Access Issue"] },
      ],
      tags: [
        { name: "VIP", color: "#7c3aed" },
        { name: "Billing", color: "#2563eb" },
        { name: "Escalated", color: "#dc2626" },
        { name: "Bug", color: "#d97706" },
      ],
      customViews: [
        { id: "view_urgent", name: "Urgent & Overdue", filters: { priority: "URGENT" }, createdByName: "System" },
        { id: "view_unassigned", name: "Open Queue", filters: { status: "OPEN" }, createdByName: "System" },
      ],
      permissions: [
        { roleLevel: 0, roleLabel: "SuperAdmin (L0)", canViewAll: true, canReply: true, canDelete: true, canManageSla: true, canManageRules: true, canManageSettings: true },
        { roleLevel: 2, roleLabel: "CEO / Director (L1-L2)", canViewAll: true, canReply: true, canDelete: true, canManageSla: true, canManageRules: true, canManageSettings: true },
        { roleLevel: 4, roleLabel: "Department Head (L4)", canViewAll: true, canReply: true, canDelete: false, canManageSla: true, canManageRules: true, canManageSettings: false },
        { roleLevel: 5, roleLabel: "Manager (L5)", canViewAll: true, canReply: true, canDelete: false, canManageSla: false, canManageRules: true, canManageSettings: false },
        { roleLevel: 6, roleLabel: "Team Lead (L6)", canViewAll: false, canReply: true, canDelete: false, canManageSla: false, canManageRules: false, canManageSettings: false },
        { roleLevel: 7, roleLabel: "Staff / Agent (L7)", canViewAll: false, canReply: true, canDelete: false, canManageSla: false, canManageRules: false, canManageSettings: false },
      ],
      workflows: [
        { fromStatus: "OPEN", toStatus: "REPLIED", allowedMinLevel: 7, requireComment: false },
        { fromStatus: "REPLIED", toStatus: "ON_HOLD", allowedMinLevel: 7, requireComment: true },
        { fromStatus: "REPLIED", toStatus: "RESOLVED", allowedMinLevel: 7, requireComment: false },
        { fromStatus: "RESOLVED", toStatus: "CLOSED", allowedMinLevel: 6, requireComment: false },
      ],
      erpNext: {
        enabled: false,
        instanceUrl: "https://erp.novacrm.io",
        apiKeyMasked: "erp_live_••••••••492a",
        twoWaySync: true,
      },
    });
  }

  const slaCount = await Sla.countDocuments({ tenantId });
  if (slaCount === 0) {
    await Sla.insertMany([
      { tenantId, name: "Urgent SLA", description: "Critical production or VIP blocker", priority: "URGENT", category: "ALL", firstResponseMinutes: 15, resolutionMinutes: 120, businessHoursOnly: false, isDefault: false, isActive: true },
      { tenantId, name: "High Priority SLA", description: "High impact customer issue", priority: "HIGH", category: "ALL", firstResponseMinutes: 25, resolutionMinutes: 180, businessHoursOnly: true, isDefault: false, isActive: true },
      { tenantId, name: "Standard SLA", description: "Default medium priority SLA", priority: "MEDIUM", category: "ALL", firstResponseMinutes: 60, resolutionMinutes: 480, businessHoursOnly: true, isDefault: true, isActive: true },
      { tenantId, name: "Low Priority SLA", description: "General inquiry or feature request", priority: "LOW", category: "ALL", firstResponseMinutes: 240, resolutionMinutes: 1440, businessHoursOnly: true, isDefault: false, isActive: true },
    ]);
  }

  const replyCount = await SavedReply.countDocuments({ tenantId });
  if (replyCount === 0) {
    await SavedReply.insertMany([
      { tenantId, title: "Greeting & Investigation", shortcut: "/investigate", category: "General", body: "Hello! Thank you for reaching out to our support team. We have received your request and are actively investigating it. We will update you shortly.", createdByName: "System" },
      { tenantId, title: "Request Shipment / Order ID", shortcut: "/shipment", category: "Logistics", body: "Could you please share your Shipment ID or Order Reference number so we can trace this immediately for you?", createdByName: "System" },
      { tenantId, title: "Resolution Confirmation", shortcut: "/resolved", category: "Closing", body: "We are glad to confirm this issue has been resolved. Please rate your experience from the Customer Portal if everything looks good!", createdByName: "System" },
    ]);
  }

  const kbCount = await Kb.countDocuments({ tenantId });
  if (kbCount === 0) {
    await Kb.insertMany([
      { tenantId, title: "How to track your support ticket", slug: "how-to-track-ticket", category: "Getting Started", summary: "Use the Customer Portal to check live ticket status and SLA timers.", content: "Open the Customer Self-Service Portal and enter your ticket number or email to view real-time status updates, agent replies, and submit feedback once resolved.", isPublished: true, views: 42, helpfulYes: 18, helpfulNo: 1, tags: ["portal", "tickets"], authorName: "Support Team" },
      { tenantId, title: "Understanding SLA Response & Resolution Times", slug: "sla-response-times", category: "Policies", summary: "First response and resolution targets by priority level.", content: "Urgent tickets receive a first response within 15 minutes and resolution within 2 hours. High priority tickets have a 25-minute first response target.", isPublished: true, views: 29, helpfulYes: 12, helpfulNo: 0, tags: ["sla", "priority"], authorName: "Support Team" },
    ]);
  }
}

export async function resolveSlaForTicket(
  conn: Connection,
  tenantId: Types.ObjectId | string,
  priority: TicketPriority,
  category: string,
  baseTime: Date = new Date()
) {
  const Sla = getHelpdeskSlaPolicyModel(conn);
  let policy = await Sla.findOne({ tenantId, priority, category, isActive: true }).lean();
  if (!policy) {
    policy = await Sla.findOne({ tenantId, priority, category: "ALL", isActive: true }).lean();
  }
  if (!policy) {
    policy = await Sla.findOne({ tenantId, isDefault: true, isActive: true }).lean();
  }
  if (!policy) {
    return {
      slaPolicyId: null,
      slaPolicyName: "Standard SLA",
      firstResponseDueAt: new Date(baseTime.getTime() + 60 * 60_000),
      resolutionDueAt: new Date(baseTime.getTime() + 480 * 60_000),
    };
  }
  return {
    slaPolicyId: policy._id,
    slaPolicyName: policy.name,
    firstResponseDueAt: new Date(baseTime.getTime() + policy.firstResponseMinutes * 60_000),
    resolutionDueAt: new Date(baseTime.getTime() + policy.resolutionMinutes * 60_000),
  };
}

export async function applyAssignmentRules(
  conn: Connection,
  tenantId: Types.ObjectId | string,
  input: { channel?: string; priority?: string; category?: string; subject?: string; description?: string }
) {
  const Rule = getHelpdeskAssignmentRuleModel(conn);
  const rules = await Rule.find({ tenantId, isActive: true }).sort({ createdAt: 1 });

  let assignedTeam = "Technical Support";
  let assignedToId: Types.ObjectId | null = null;
  let assignedToName = "Unassigned";
  let priorityOverride: string | undefined;
  const addedTags: string[] = [];

  for (const rule of rules) {
    const cond = rule.conditions || {};
    if (cond.channel && cond.channel !== input.channel) continue;
    if (cond.priority && cond.priority !== input.priority) continue;
    if (cond.category && cond.category !== input.category) continue;
    if (cond.keyword) {
      const hay = `${input.subject || ""} ${input.description || ""}`.toLowerCase();
      if (!hay.includes(cond.keyword.toLowerCase())) continue;
    }

    assignedTeam = rule.targetTeam || assignedTeam;
    if (rule.autoSetPriority) priorityOverride = rule.autoSetPriority;
    if (rule.autoAddTag) addedTags.push(rule.autoAddTag);

    if (rule.agentPool && rule.agentPool.length > 0) {
      const idx = rule.mode === "ROUND_ROBIN" ? rule.roundRobinIndex % rule.agentPool.length : 0;
      const chosen = rule.agentPool[idx];
      if (chosen) {
        assignedToId = chosen.userId as unknown as Types.ObjectId;
        assignedToName = chosen.name;
      }
      if (rule.mode === "ROUND_ROBIN") {
        rule.roundRobinIndex = (rule.roundRobinIndex + 1) % rule.agentPool.length;
      }
    }
    rule.executionCount = (rule.executionCount || 0) + 1;
    await rule.save();
    break;
  }

  return { assignedTeam, assignedToId, assignedToName, priorityOverride, addedTags };
}

export async function generateNextTicketNumber(conn: Connection, tenantId: Types.ObjectId | string) {
  const Ticket = getHelpdeskTicketModel(conn);
  const count = await Ticket.countDocuments({ tenantId });
  let num = 1001 + count;
  while (await Ticket.exists({ tenantId, ticketNumber: `HD-${num}` })) {
    num += 1;
  }
  return `HD-${num}`;
}
