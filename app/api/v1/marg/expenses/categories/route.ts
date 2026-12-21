import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getMargCompanyModel } from "@/models/MargErp";
import { getMargAccountGroupModel, getMargAccountModel } from "@/models/MargAccounting";
import { getMargExpenseCategoryModel } from "@/models/MargExpense";
import { MargExpenseService } from "@/lib/marg/expense.service";
import { guardMargRoute } from "@/lib/marg/guard";

const CreateCategorySchema = z.object({
  companyId: z.string().min(1),
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(40).optional(),
  expenseNature: z.enum(["DIRECT", "INDIRECT"]).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const companyId = req.nextUrl.searchParams.get("companyId");
    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "list",
      permission: "accounts.voucher.view",
      companyId: companyId || undefined,
    });
    if (!guard.ok) return guard.response;
    if (!companyId) return NextResponse.json({ error: "companyId is required" }, { status: 400 });

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) return NextResponse.json({ error: "Company not found" }, { status: 404 });

    await MargExpenseService.seedDefaultCategories(conn, guard.user.tenantId, companyId);
    const data = await getMargExpenseCategoryModel(conn)
      .find({ tenantId: guard.user.tenantId, companyId, isActive: true })
      .sort({ isSystem: -1, name: 1 })
      .lean();

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load categories" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = CreateCategorySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid category" }, { status: 400 });
    }

    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "create",
      permission: "accounts.master.manage",
      companyId: parsed.data.companyId,
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    await MargExpenseService.seedDefaultCategories(conn, guard.user.tenantId, parsed.data.companyId);

    const nature = parsed.data.expenseNature || "INDIRECT";
    const code = (
      parsed.data.code || parsed.data.name.replace(/[^a-zA-Z0-9]+/g, "_")
    )
      .toUpperCase()
      .replace(/^_+|_+$/g, "");

    const grp = await getMargAccountGroupModel(conn).findOne({
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      code: nature === "DIRECT" ? "DIRECT_EXPENSES" : "INDIRECT_EXPENSES",
    });

    const acc = grp
      ? await getMargAccountModel(conn).findOneAndUpdate(
          { tenantId: guard.user.tenantId, companyId: parsed.data.companyId, code: `EXP_${code}` },
          {
            $setOnInsert: {
              tenantId: guard.user.tenantId,
              companyId: parsed.data.companyId,
              groupId: grp._id,
              code: `EXP_${code}`,
              name: `${parsed.data.name.trim()} Expense`,
              nature: "EXPENSE",
              isSystem: false,
              isActive: true,
            },
          },
          { upsert: true, returnDocument: "after" }
        )
      : null;

    const created = await getMargExpenseCategoryModel(conn).create({
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      code,
      name: parsed.data.name.trim(),
      expenseNature: nature,
      accountId: acc?._id || null,
      isSystem: false,
      isActive: true,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create category" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardMargRoute(req, {
    resourceType: "Ledger",
    action: "delete",
    permission: "accounts.master.manage",
  });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const cat = await getMargExpenseCategoryModel(conn).findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!cat) return NextResponse.json({ ok: true });
  if (cat.isSystem) {
    return NextResponse.json({ error: "System categories cannot be deleted." }, { status: 400 });
  }
  await getMargExpenseCategoryModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
