export type DepartmentCode =
  | "PLATFORM"
  | "GOVERNANCE"
  | "EXECUTIVE"
  | "SALES"
  | "MARKETING"
  | "ENGINEERING"
  | "OPERATIONS"
  | "FINANCE"
  | "HR_ADMIN"
  | "SUPPLY_CHAIN"
  | "LEGAL_SECURITY"
  | "CUSTOMER_COMMERCE"
  | "EXTERNAL";

export type HierarchyTier =
  | "SUPERADMIN"
  | "DIRECTOR"
  | "CEO"
  | "CSUITE"
  | "DEPARTMENT_HEAD"
  | "MANAGER"
  | "TEAM_LEAD"
  | "STAFF"
  | "EXTERNAL";

export type PolicyAction =
  | "create"
  | "read"
  | "update"
  | "delete"
  | "list"
  | "export"
  | "import"
  | "assign"
  | "approve"
  | "reject"
  | "cancel"
  | "reopen"
  | "close"
  | "refund"
  | "pay"
  | "publish"
  | "configure"
  | "impersonate";

export type PolicyScope =
  | "self"
  | "direct_reports"
  | "reporting_tree"
  | "assigned_team"
  | "department"
  | "branch"
  | "region"
  | "brand"
  | "company"
  | "group"
  | "explicit_records";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  department: DepartmentCode;
  tier: HierarchyTier;
  hierarchyLevel: number; // 0 = SuperAdmin, 1 = Director/MD, 2 = CEO, 3 = C-Suite, 4 = Dept Head, 5 = Manager, 6 = Lead, 7 = Staff, 8 = External
  tenantId: string;
  tenantName: string;
  orgUnitId?: string;
  orgUnitName?: string;
  companyId?: string;
  companyName?: string;
  allowedModules: string[];
  tokenVersion: number;
}
