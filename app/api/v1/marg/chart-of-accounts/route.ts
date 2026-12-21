import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";
import { getMargAccountGroupModel, getMargAccountModel } from "@/models/MargAccounting";
import { MargAccountingService } from "@/lib/marg/accounting.service";

const CreateAccountSchema = z.object({
  companyId: z.string().min(1),
  groupId: z.string().min(1),
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(120),
  nature: z.enum(["ASSET", "LIABILITY", "INCOME", "EXPENSE"]),
  openingBalance: z.number().min(0).optional(),
  openingType: z.enum(["DR", "CR"]).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
    if (!guard.ok) return guard.response;

    const companyId = req.nextUrl.searchParams.get("companyId");
    if (!companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    await MargAccountingService.seedCompanyChartOfAccounts(conn, guard.user.tenantId, companyId);

    const [groups, accounts] = await Promise.all([
      getMargAccountGroupModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId })
        .sort({ nature: 1, name: 1 })
        .lean(),
      getMargAccountModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, isActive: true })
        .sort({ name: 1 })
        .lean(),
    ]);

    return NextResponse.json({ groups, accounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load chart of accounts" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
    if (!guard.ok) return guard.response;

    const parsed = CreateAccountSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: parsed.data.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const created = await getMargAccountModel(conn).create({
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      groupId: parsed.data.groupId,
      code: parsed.data.code.toUpperCase().trim(),
      name: parsed.data.name.trim(),
      nature: parsed.data.nature,
      openingBalance: parsed.data.openingBalance ?? 0,
      openingType: parsed.data.openingType ?? "DR",
      isSystem: false,
      isActive: true,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create account" },
      { status: 400 }
    );
  }
}
