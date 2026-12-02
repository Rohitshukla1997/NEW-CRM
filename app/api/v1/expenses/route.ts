import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getExpenseClaimModel } from "@/models/Phase3";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateExpenseSchema = z.object({
  category: z.enum(["TRAVEL", "BRANCH_OPEX", "CLIENT_MEETING", "FIELD_FUEL"]).default("TRAVEL"),
  amount: z.number().min(1),
  notes: z.string().default(""),
});

const ApproveExpenseSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["APPROVED", "REJECTED"]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Expense",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const ExpenseClaim = getExpenseClaimModel(conn);

  const claims = await ExpenseClaim.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: claims });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid expense claim" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Expense",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const ExpenseClaim = getExpenseClaimModel(conn);
  const count = await ExpenseClaim.countDocuments({ tenantId: guard.user.tenantId });

  const created = await ExpenseClaim.create({
    tenantId: guard.user.tenantId,
    claimNumber: `EXP-${5001 + count}`,
    employeeName: guard.user.name,
    category: parsed.data.category,
    amount: parsed.data.amount,
    notes: parsed.data.notes,
    status: "PENDING",
    createdBy: guard.user.id,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = ApproveExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid expense update" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const ExpenseClaim = getExpenseClaimModel(conn);
  const existing = await ExpenseClaim.findById(parsed.data.id).lean();
  if (!existing) {
    return NextResponse.json({ error: "Expense not found" }, { status: 404 });
  }

  // Enforce Maker-Checker on expense approval!
  const guard = await guardApiRoute(req, {
    resourceType: "Expense",
    action: "approve",
    resourceId: parsed.data.id,
    createdById: existing.createdBy ? String(existing.createdBy) : undefined,
  });
  if (!guard.ok) return guard.response;

  const updated = await ExpenseClaim.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
