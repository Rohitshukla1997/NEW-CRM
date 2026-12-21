export type MargPermissionKey =
  | "sales.invoice.view"
  | "sales.invoice.create"
  | "sales.invoice.edit_draft"
  | "sales.invoice.approve"
  | "sales.invoice.post"
  | "sales.invoice.cancel"
  | "purchase.invoice.view"
  | "purchase.invoice.create"
  | "purchase.invoice.approve"
  | "purchase.invoice.post"
  | "accounts.voucher.view"
  | "accounts.voucher.create"
  | "accounts.voucher.approve"
  | "accounts.voucher.post"
  | "accounts.voucher.reverse"
  | "accounts.master.manage"
  | "accounts.period.close"
  | "accounts.period.reopen"
  | "gst.report.view"
  | "gst.return.prepare"
  | "gst.return.approve"
  | "gst.return.submit"
  | "inventory.adjust"
  | "inventory.transfer"
  | "bank.reconcile";

export interface MargAuthSubject {
  id: string;
  hierarchyLevel: number;
  tier: string;
  department: string;
  companyId?: string;
  allowedModules?: string[];
}

export function evaluateMargPermission(
  user: MargAuthSubject,
  params: {
    permission: MargPermissionKey;
    targetCompanyId?: string;
    createdById?: string;
    requiresMakerChecker?: boolean;
  }
): { allowed: boolean; reason: string } {
  // 1. L0 SuperAdmin has full platform root access (except maker-checker when explicitly required)
  if (user.hierarchyLevel === 0 || user.tier === "SUPERADMIN") {
    if (params.requiresMakerChecker && params.createdById && params.createdById === user.id) {
      return { allowed: false, reason: "Maker-Checker violation: creator cannot approve own transaction." };
    }
    return { allowed: true, reason: "L0 SUPERADMIN authorized" };
  }

  // 2. Module assignment check
  if (user.allowedModules && user.allowedModules.length > 0 && !user.allowedModules.includes("deals")) {
    return { allowed: false, reason: "Module 'deals' is not assigned to this user." };
  }

  // 3. Company scope check for L3-L8 when user is bound to a specific companyId
  if (
    user.hierarchyLevel >= 3 &&
    user.companyId &&
    params.targetCompanyId &&
    user.companyId !== params.targetCompanyId
  ) {
    return {
      allowed: false,
      reason: `Cross-company access denied: user is scoped to company ${user.companyId}.`,
    };
  }

  // 4. Maker-Checker check
  if (params.requiresMakerChecker && params.createdById && params.createdById === user.id) {
    return { allowed: false, reason: "Maker-Checker violation: creator cannot approve own transaction." };
  }

  const lvl = user.hierarchyLevel;

  // 5. L8 External: read-only view only
  if (lvl >= 8) {
    const viewOnly =
      params.permission.endsWith(".view") || params.permission === "gst.report.view";
    return viewOnly
      ? { allowed: true, reason: "L8 EXTERNAL read-only access" }
      : { allowed: false, reason: "L8 EXTERNAL has read-only access." };
  }

  // 6. Period close / reopen: L0-L3 only
  if (params.permission === "accounts.period.close" || params.permission === "accounts.period.reopen") {
    return lvl <= 3
      ? { allowed: true, reason: `L${lvl} executive period control` }
      : { allowed: false, reason: "Only L0-L3 executives can close or reopen financial periods." };
  }

  // 7. Approvals / reversals / GST submit: L0-L5
  if (
    params.permission.endsWith(".approve") ||
    params.permission === "accounts.voucher.reverse" ||
    params.permission === "sales.invoice.cancel" ||
    params.permission === "gst.return.submit"
  ) {
    return lvl <= 5
      ? { allowed: true, reason: `L${lvl} supervisory approval/reversal authorized` }
      : { allowed: false, reason: `L${lvl} cannot approve, cancel, or reverse posted transactions.` };
  }

  // 8. Posting & bank reconciliation & inventory adjustments: L0-L7 (L6/L7 allowed for operations except L8)
  return { allowed: true, reason: `L${lvl} authorized for ${params.permission}` };
}
