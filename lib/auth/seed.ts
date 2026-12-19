import bcrypt from "bcryptjs";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTenantModel } from "@/models/Tenant";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getUserModel } from "@/models/User";
import { getSuperAdminCredentialModel } from "@/models/SuperAdminCredential";
import { encryptSecret } from "@/lib/crm/pipeline-scope";
import type { DepartmentCode, HierarchyTier } from "@/types/auth.types";

interface SeedUserSpec {
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  department: DepartmentCode;
  tier: HierarchyTier;
  hierarchyLevel: number;
  orgCode: string;
  allowedModules: string[];
}

const SEED_USERS: SeedUserSpec[] = [
  {
    name: "Vikram Mehta",
    email: "director@novacrm.io",
    roleCode: "DIRECTOR",
    roleTitle: "Managing Director",
    department: "GOVERNANCE",
    tier: "DIRECTOR",
    hierarchyLevel: 1,
    orgCode: "EXEC",
    allowedModules: ["overview", "org", "users", "policies", "audit", "leads", "deals", "tasks", "orders", "billing", "support", "hr", "procurement", "finance", "telemetry", "engineering", "legal", "portal", "contacts", "reports", "settings"],
  },
  {
    name: "Ananya Sharma",
    email: "ceo@novacrm.io",
    roleCode: "CEO",
    roleTitle: "Chief Executive Officer",
    department: "GOVERNANCE",
    tier: "CEO",
    hierarchyLevel: 2,
    orgCode: "EXEC",
    allowedModules: ["overview", "org", "users", "policies", "audit", "leads", "deals", "tasks", "orders", "billing", "support", "hr", "procurement", "finance", "telemetry", "engineering", "legal", "portal", "contacts", "reports", "settings"],
  },
  {
    name: "Rohan Verma",
    email: "coo@novacrm.io",
    roleCode: "COO",
    roleTitle: "Chief Operating Officer",
    department: "OPERATIONS",
    tier: "CSUITE",
    hierarchyLevel: 3,
    orgCode: "OPS",
    allowedModules: ["overview", "users", "leads", "deals", "tasks", "orders", "support", "reports"],
  },
  {
    name: "Siddharth Rao",
    email: "cto@novacrm.io",
    roleCode: "CTO",
    roleTitle: "Chief Technology Officer",
    department: "ENGINEERING",
    tier: "CSUITE",
    hierarchyLevel: 3,
    orgCode: "ENG",
    allowedModules: ["overview", "users", "engineering", "reports", "settings"],
  },
  {
    name: "Neha Kapoor",
    email: "cfo@novacrm.io",
    roleCode: "CFO",
    roleTitle: "Chief Financial Officer",
    department: "FINANCE",
    tier: "CSUITE",
    hierarchyLevel: 3,
    orgCode: "FIN",
    allowedModules: ["overview", "users", "deals", "billing", "procurement", "finance", "reports", "settings"],
  },
  {
    name: "Arjun Nair",
    email: "cso@novacrm.io",
    roleCode: "CSO",
    roleTitle: "Chief Sales Officer",
    department: "SALES",
    tier: "CSUITE",
    hierarchyLevel: 3,
    orgCode: "SALES",
    allowedModules: ["overview", "users", "leads", "deals", "tasks", "orders", "contacts", "reports"],
  },
  {
    name: "Priya Menon",
    email: "chro@novacrm.io",
    roleCode: "CHRO",
    roleTitle: "Chief Human Resources Officer",
    department: "HR_ADMIN",
    tier: "CSUITE",
    hierarchyLevel: 3,
    orgCode: "HR",
    allowedModules: ["overview", "users", "hr", "reports", "settings"],
  },
  {
    name: "Karan Patel",
    email: "sales.staff@novacrm.io",
    roleCode: "BDE",
    roleTitle: "Business Development Executive",
    department: "SALES",
    tier: "STAFF",
    hierarchyLevel: 7,
    orgCode: "SALES",
    allowedModules: ["overview", "leads", "deals", "tasks", "contacts"],
  },
  {
    name: "Devika Joshi",
    email: "dev.staff@novacrm.io",
    roleCode: "DEVELOPER",
    roleTitle: "Full-Stack Developer",
    department: "ENGINEERING",
    tier: "STAFF",
    hierarchyLevel: 7,
    orgCode: "ENG",
    allowedModules: ["overview", "tasks", "reports"],
  },
  {
    name: "Amit Kumar",
    email: "tech.staff@novacrm.io",
    roleCode: "TECHNICIAN",
    roleTitle: "Field Technician",
    department: "OPERATIONS",
    tier: "STAFF",
    hierarchyLevel: 7,
    orgCode: "OPS",
    allowedModules: ["overview", "tasks"],
  },
  {
    name: "Sneha Gupta",
    email: "finance.staff@novacrm.io",
    roleCode: "BILLING_EXEC",
    roleTitle: "Billing & Accounts Executive",
    department: "FINANCE",
    tier: "STAFF",
    hierarchyLevel: 7,
    orgCode: "FIN",
    allowedModules: ["overview", "deals", "reports"],
  },
];

export async function ensureSeededUsers() {
  const conn = await getCoreConnection();
  const Tenant = getTenantModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);
  const SuperAdminCredential = getSuperAdminCredentialModel(conn);

  let tenant = await Tenant.findOne({ slug: "hb-gadget-enterprise" });
  if (!tenant) {
    tenant = await Tenant.create({
      name: "HB Gadget Enterprise",
      slug: "hb-gadget-enterprise",
      status: "ACTIVE",
      plan: "ENTERPRISE",
      enabledModules: ["CRM", "OMS", "INVENTORY", "BILLING", "HRMS", "TELEMETRY", "ENGINEERING"],
    });
  }

  // Ensure dedicated superadmin_credentials collection has plain-text password
  await SuperAdminCredential.findOneAndUpdate(
    { username: "superadmin" },
    {
      $setOnInsert: {
        tenantId: tenant._id,
        username: "superadmin",
        email: "superadmin@novacrm.io",
        name: "Platform Super Admin",
        password: "demo1234",
        roleCode: "SUPERADMIN",
        roleTitle: "Super Administrator",
        tokenVersion: 1,
        isActive: true,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  // Migrate any legacy hashed superadmin doc to plain-text password if password field is missing
  await SuperAdminCredential.updateOne(
    { username: "superadmin", password: { $exists: false } },
    { $set: { password: "demo1234" }, $unset: { passwordHash: 1 } }
  );

  // Remove any legacy SUPERADMIN doc from standard users collection
  await User.deleteMany({ tenantId: tenant._id, roleCode: "SUPERADMIN" });

  const existingCount = await User.countDocuments({ tenantId: tenant._id });
  if (existingCount >= SEED_USERS.length) {
    return { seeded: false, count: existingCount };
  }

  const deptSpecs = [
    { code: "EXEC", name: "Executive & Governance", unitType: "HOLDING" as const, departmentCode: "GOVERNANCE" },
    { code: "SALES", name: "Sales Department", unitType: "DEPARTMENT" as const, departmentCode: "SALES" },
    { code: "ENG", name: "Engineering & IT", unitType: "DEPARTMENT" as const, departmentCode: "ENGINEERING" },
    { code: "OPS", name: "Operations & Field Service", unitType: "DEPARTMENT" as const, departmentCode: "OPERATIONS" },
    { code: "FIN", name: "Finance & Accounting", unitType: "DEPARTMENT" as const, departmentCode: "FINANCE" },
    { code: "HR", name: "HR & Admin", unitType: "DEPARTMENT" as const, departmentCode: "HR_ADMIN" },
  ];

  const orgMap = new Map<string, { id: string; name: string }>();
  for (const d of deptSpecs) {
    const unit = await OrgUnit.findOneAndUpdate(
      { tenantId: tenant._id, name: d.name },
      {
        $setOnInsert: {
          tenantId: tenant._id,
          organizationName: "NovaCRM Corp",
          name: d.name,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    orgMap.set(d.code, { id: String(unit._id), name: unit.name });
  }

  const passwordHash = await bcrypt.hash("demo1234", 10);

  for (const spec of SEED_USERS) {
    const org = orgMap.get(spec.orgCode);
    await User.findOneAndUpdate(
      { email: spec.email },
      {
        $setOnInsert: {
          tenantId: tenant._id,
          name: spec.name,
          email: spec.email,
          passwordHash,
          passwordEncrypted: encryptSecret("demo1234"),
          roleCode: spec.roleCode,
          roleTitle: spec.roleTitle,
          department: spec.department,
          tier: spec.tier,
          hierarchyLevel: spec.hierarchyLevel,
          orgUnitId: org?.id ?? null,
          orgUnitName: org?.name ?? "",
          allowedModules: spec.allowedModules,
          tokenVersion: 1,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
  }

  const finalCount = await User.countDocuments({ tenantId: tenant._id });
  return { seeded: true, count: finalCount };
}
