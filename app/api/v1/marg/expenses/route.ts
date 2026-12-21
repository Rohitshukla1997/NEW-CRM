import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getMargCompanyModel } from "@/models/MargErp";
import { getMargExpenseModel } from "@/models/MargExpense";
import { MargExpenseService } from "@/lib/marg/expense.service";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";
import { guardMargRoute } from "@/lib/marg/guard";
import { round2 } from "@/lib/marg/decimal";

const CreateExpenseSchema = z.object({
  companyId: z.string().min(1),
  actionMode: z.enum(["SAVE_DRAFT", "SUBMIT", "POST"]).optional(),
  expenseDate: z.string().optional(),
  categoryCode: z.string().min(1),
  categoryName: z.string().optional(),
  expenseNature: z.enum(["DIRECT", "INDIRECT"]).optional(),
  title: z.string().min(2),
  vendorLedgerId: z.string().nullable().optional(),
  vendorName: z.string().optional(),
  department: z.string().optional(),
  branch: z.string().optional(),
  cashBankId: z.string().nullable().optional(),
  mode: z.enum(["CASH", "BANK", "UPI", "CHEQUE", "NEFT", "RTGS"]).optional(),
  referenceNo: z.string().optional(),
  amount: z.number().positive(),
  discountAmount: z.number().min(0).optional(),
  gstPct: z.number().min(0).max(100).optional(),
  isGstEligible: z.boolean().optional(),
  paidAmount: z.number().min(0).optional(),
  attachments: z
    .array(z.object({ name: z.string(), url: z.string(), mimeType: z.string().optional() }))
    .optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const companyId = req.nextUrl.searchParams.get("companyId");
    const guard = await guardMargRoute(req, {
      resourceType: "Payment",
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

    const categoryCode = req.nextUrl.searchParams.get("categoryCode");
    const statusFilter = req.nextUrl.searchParams.get("status");
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");

    const query: Record<string, unknown> = { tenantId: guard.user.tenantId, companyId };
    if (categoryCode && categoryCode !== "ALL") query.categoryCode = categoryCode;
    if (statusFilter && statusFilter !== "ALL") query.status = statusFilter;
    if (from || to) {
      const range: Record<string, Date> = {};
      if (from) range.$gte = new Date(from);
      if (to) {
        const d = new Date(to);
        d.setHours(23, 59, 59, 999);
        range.$lte = d;
      }
      query.expenseDate = range;
    }

    const [rows, allCompanyRows, activeFy] = await Promise.all([
      getMargExpenseModel(conn).find(query).sort({ expenseDate: -1, createdAt: -1 }).limit(300).lean(),
      getMargExpenseModel(conn).find({ tenantId: guard.user.tenantId, companyId }).lean(),
      MargFinancialYearService.ensureActive(conn, guard.user.tenantId, companyId),
    ]);

    // Official Dashboard & Analytics strictly from POSTED expenses
    const postedAll = allCompanyRows.filter((r) => r.status === "POSTED");
    const postedFiltered = rows.filter((r) => r.status === "POSTED");

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStr = now.toISOString().slice(0, 7);

    const todayTotal = round2(
      postedAll
        .filter((r) => new Date(r.expenseDate).toISOString().slice(0, 10) === todayStr)
        .reduce((s, r) => s + (r.totalAmount || 0), 0)
    );
    const monthTotal = round2(
      postedAll
        .filter((r) => new Date(r.expenseDate).toISOString().slice(0, 7) === monthStr)
        .reduce((s, r) => s + (r.totalAmount || 0), 0)
    );
    const fyTotal = round2(
      postedAll
        .filter((r) => String(r.financialYearId || "") === String(activeFy._id))
        .reduce((s, r) => s + (r.totalAmount || 0), 0)
    );
    const pendingApprovalCount = allCompanyRows.filter((r) => r.status === "PENDING_APPROVAL").length;
    const unpaidRows = postedAll.filter((r) => (r.balanceDue || 0) > 0);
    const unpaidCount = unpaidRows.length;
    const unpaidAmount = round2(unpaidRows.reduce((s, r) => s + (r.balanceDue || 0), 0));
    const totalPosted = round2(postedAll.reduce((s, r) => s + (r.totalAmount || 0), 0));
    const gstInputTotal = round2(
      postedFiltered.filter((r) => r.isGstEligible).reduce((s, r) => s + (r.gstAmount || 0), 0)
    );

    const groupSum = (keyFn: (r: (typeof postedFiltered)[0]) => string) => {
      const map = new Map<string, { label: string; count: number; total: number; gst: number }>();
      for (const r of postedFiltered) {
        const k = keyFn(r) || "Unspecified";
        const cur = map.get(k) || { label: k, count: 0, total: 0, gst: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + (r.totalAmount || 0));
        cur.gst = round2(cur.gst + (r.gstAmount || 0));
        map.set(k, cur);
      }
      return Array.from(map.values()).sort((a, b) => b.total - a.total);
    };

    return NextResponse.json({
      data: rows,
      summary: {
        todayTotal,
        monthTotal,
        fyTotal,
        pendingApprovalCount,
        unpaidCount,
        unpaidAmount,
        totalPosted,
        gstInputTotal,
      },
      analytics: {
        byCategory: groupSum((r) => r.categoryName || r.categoryCode),
        byVendor: groupSum((r) => r.vendorName || "Cash / Walk-in"),
        byDepartment: groupSum((r) => r.department || "General"),
        byBranch: groupSum((r) => r.branch || "Main"),
        byCashBank: groupSum((r) => r.cashBankName || "Unpaid / Payable"),
        monthlyTrend: groupSum((r) => new Date(r.expenseDate).toISOString().slice(0, 7)).sort((a, b) =>
          a.label.localeCompare(b.label)
        ),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load expenses" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = CreateExpenseSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid expense" }, { status: 400 });
    }

    const guard = await guardMargRoute(req, {
      resourceType: "Payment",
      action: "create",
      permission: "accounts.voucher.create",
      companyId: parsed.data.companyId,
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const created = await MargExpenseService.saveAndMaybePost(conn, {
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      actionMode: parsed.data.actionMode || "POST",
      expenseDate: parsed.data.expenseDate ? new Date(parsed.data.expenseDate) : new Date(),
      categoryCode: parsed.data.categoryCode,
      categoryName: parsed.data.categoryName,
      expenseNature: parsed.data.expenseNature,
      title: parsed.data.title,
      vendorLedgerId: parsed.data.vendorLedgerId,
      vendorName: parsed.data.vendorName,
      department: parsed.data.department,
      branch: parsed.data.branch,
      cashBankId: parsed.data.cashBankId,
      mode: parsed.data.mode,
      referenceNo: parsed.data.referenceNo,
      amount: parsed.data.amount,
      discountAmount: parsed.data.discountAmount,
      gstPct: parsed.data.gstPct,
      isGstEligible: parsed.data.isGstEligible,
      paidAmount: parsed.data.paidAmount,
      attachments: (parsed.data.attachments || []).map((a) => ({
        name: a.name,
        url: a.url,
        mimeType: a.mimeType || "application/octet-stream",
      })),
      notes: parsed.data.notes,
      userId: guard.user.id,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save expense" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action as string | undefined;

    const conn = await getCoreConnection();
    const existing = await getMargExpenseModel(conn).findOne({
      _id: body.id,
      tenantId: body.tenantId || undefined,
    });

    const permissionMap: Record<string, { perm: "accounts.voucher.approve" | "accounts.voucher.reverse" | "accounts.voucher.create" | "accounts.voucher.post"; act: "approve" | "cancel" | "reject" | "update" }> = {
      APPROVE: { perm: "accounts.voucher.approve", act: "approve" },
      REJECT: { perm: "accounts.voucher.approve", act: "reject" },
      CANCEL: { perm: "accounts.voucher.reverse", act: "cancel" },
      POST: { perm: "accounts.voucher.post", act: "update" },
      PAY: { perm: "accounts.voucher.create", act: "update" },
    };
    const cfg = permissionMap[action || ""] || { perm: "accounts.voucher.create" as const, act: "update" as const };

    const guard = await guardMargRoute(req, {
      resourceType: "Payment",
      action: cfg.act,
      permission: cfg.perm,
      companyId: body.companyId || (existing ? String(existing.companyId) : undefined),
      createdById: existing?.createdById,
      requiresMakerChecker: action === "APPROVE" || action === "REJECT",
    });
    if (!guard.ok) return guard.response;

    const doc = await getMargExpenseModel(conn).findOne({
      _id: body.id,
      tenantId: guard.user.tenantId,
    });
    if (!doc) return NextResponse.json({ error: "Expense not found" }, { status: 404 });

    if (action === "SUBMIT") {
      if (doc.status !== "DRAFT") return NextResponse.json({ error: "Only DRAFT expenses can be submitted." }, { status: 400 });
      doc.status = "PENDING_APPROVAL";
      await doc.save();
      return NextResponse.json({ data: doc });
    }

    if (action === "APPROVE") {
      if (doc.status !== "PENDING_APPROVAL" && doc.status !== "DRAFT") {
        return NextResponse.json({ error: "Only DRAFT or PENDING_APPROVAL expenses can be approved." }, { status: 400 });
      }
      doc.status = "APPROVED";
      doc.approvedById = guard.user.id;
      await doc.save();
      return NextResponse.json({ data: doc });
    }

    if (action === "REJECT") {
      if (doc.status !== "PENDING_APPROVAL") {
        return NextResponse.json({ error: "Only PENDING_APPROVAL expenses can be rejected." }, { status: 400 });
      }
      doc.status = "REJECTED";
      doc.rejectedReason = body.reason || "Rejected by approver";
      await doc.save();
      return NextResponse.json({ data: doc });
    }

    if (action === "POST") {
      const posted = await MargExpenseService.postExisting(conn, {
        tenantId: guard.user.tenantId,
        companyId: String(doc.companyId),
        expenseId: String(doc._id),
        userId: guard.user.id,
      });
      return NextResponse.json({ data: posted });
    }

    if (action === "PAY") {
      const paid = await MargExpenseService.recordPayment(conn, {
        tenantId: guard.user.tenantId,
        companyId: String(doc.companyId),
        expenseId: String(doc._id),
        cashBankId: body.cashBankId,
        amount: Number(body.amount || 0),
        mode: body.mode,
        referenceNo: body.referenceNo,
        userId: guard.user.id,
      });
      return NextResponse.json({ data: paid });
    }

    if (action === "CANCEL") {
      const cancelled = await MargExpenseService.cancelExpense(conn, {
        tenantId: guard.user.tenantId,
        companyId: String(doc.companyId),
        expenseId: String(doc._id),
        userId: guard.user.id,
        reason: body.reason,
      });
      return NextResponse.json({ data: cancelled });
    }

    // Edit Draft
    if (doc.status !== "DRAFT") {
      return NextResponse.json({ error: "Only DRAFT expenses can be edited." }, { status: 400 });
    }
    if (body.title) doc.title = body.title.trim();
    if (body.notes !== undefined) doc.notes = body.notes;
    if (body.referenceNo !== undefined) doc.referenceNo = body.referenceNo;
    if (body.department !== undefined) doc.department = body.department;
    if (body.branch !== undefined) doc.branch = body.branch;
    await doc.save();
    return NextResponse.json({ data: doc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update expense" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardMargRoute(req, {
    resourceType: "Payment",
    action: "delete",
    permission: "accounts.voucher.create",
  });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const existing = await getMargExpenseModel(conn).findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ ok: true });

  if (existing.status !== "DRAFT" && existing.status !== "REJECTED") {
    return NextResponse.json(
      { error: "Only DRAFT or REJECTED expenses can be deleted. Use CANCEL for posted expenses." },
      { status: 400 }
    );
  }

  await getMargExpenseModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
