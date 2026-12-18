import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getBranchExpenseModel } from "@/models/InventorySuite";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  enforceMakerChecker,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "ALL").trim();

  const conn = await getCoreConnection();
  const scope = await resolveInventoryScope(conn, guard.user);
  const baseFilter = buildInventoryScopeFilter(scope);
  const filter = { ...baseFilter };
  if (status && status !== "ALL") filter.paymentStatus = status;
  if (search) {
    filter.$or = [
      { expenseType: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
    ];
  }

  const Expense = getBranchExpenseModel(conn);
  const [rows, total, totalsAgg] = await Promise.all([
    Expense.find(filter).sort({ expenseDate: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Expense.countDocuments(filter),
    Expense.aggregate<{ totalAmount: number; paidAmount: number }>([
      { $match: baseFilter },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: "$totalAmount" },
          paidAmount: { $sum: "$paidAmount" },
        },
      },
    ]),
  ]);

  const totalAmount = totalsAgg[0]?.totalAmount ?? 0;
  const paidAmount = totalsAgg[0]?.paidAmount ?? 0;

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats: {
      totalExpenseAmount: totalAmount,
      totalPaidAmount: paidAmount,
      totalPendingAmount: Math.max(0, totalAmount - paidAmount),
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const body = await req.json();
  const expenseType = String(body?.expenseType ?? "").trim();
  const totalAmount = Math.max(0, Number(body?.totalAmount ?? 0));
  const paidAmount = Math.max(0, Number(body?.paidAmount ?? 0));
  if (!expenseType) return NextResponse.json({ error: "Expense type is required" }, { status: 400 });

  const conn = await getCoreConnection();
  const created = await getBranchExpenseModel(conn).create({
    tenantId: guard.user.tenantId,
    orgUnitId: guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null,
    department: guard.user.department || "OPERATIONS",
    expenseType,
    totalAmount,
    paidAmount,
    paymentStatus: paidAmount >= totalAmount ? "Paid" : paidAmount > 0 ? "Partial" : "Pending",
    description: String(body?.description ?? "").trim(),
    expenseDate: body?.expenseDate ? new Date(body.expenseDate) : new Date(),
    paymentHistory: paidAmount > 0
      ? [{ date: new Date(), amountPaid: paidAmount, paymentMode: String(body?.paymentMode || "Bank"), notes: "Initial payment" }]
      : [],
    createdById: guard.user.id,
    createdByName: guard.user.name,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const body = await req.json();
  const id = String(body?.id ?? "");
  const amount = Math.max(0, Number(body?.amountPaid ?? 0));
  if (!Types.ObjectId.isValid(id) || amount <= 0) {
    return NextResponse.json({ error: "Valid expense id and payment amount required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Expense = getBranchExpenseModel(conn);
  const existing = await Expense.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Expense not found" }, { status: 404 });

  const mc = enforceMakerChecker(existing.createdById, guard.user.id);
  if (mc) return mc;

  existing.paidAmount += amount;
  existing.paymentStatus =
    existing.paidAmount >= existing.totalAmount ? "Paid" : existing.paidAmount > 0 ? "Partial" : "Pending";
  existing.paymentHistory = [
    ...existing.paymentHistory,
    { date: new Date(), amountPaid: amount, paymentMode: String(body.paymentMode || "Bank"), notes: String(body.notes || "") },
  ];
  await existing.save();

  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid expense id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  await getBranchExpenseModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
