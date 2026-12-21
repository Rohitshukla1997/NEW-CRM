import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel, getMargVoucherModel } from "@/models/MargErp";
import { getMargBillAllocationModel } from "@/models/MargBillAllocation";
import { MargVoucherService } from "@/lib/marg/voucher.service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const voucherType = req.nextUrl.searchParams.get("voucherType");
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (voucherType) query.voucherType = voucherType;
  if (companyId) query.companyId = companyId;

  const vouchers = await Voucher.find(query).sort({ voucherDate: -1, createdAt: -1 }).limit(200).lean();
  const ids = vouchers.map((v) => v._id);
  const allocs = await getMargBillAllocationModel(conn)
    .find({ voucherId: { $in: ids }, isReversed: false })
    .lean();

  const allocMap = new Map<string, typeof allocs>();
  for (const a of allocs) {
    const k = String(a.voucherId);
    allocMap.set(k, [...(allocMap.get(k) || []), a]);
  }

  const data = vouchers.map((v) => ({
    ...v,
    status: v.status || "POSTED",
    allocations: allocMap.get(String(v._id)) || [],
  }));
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Payment", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    if (!body.companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: body.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const voucherType: "RECEIPT" | "PAYMENT" = body.voucherType === "PAYMENT" ? "PAYMENT" : "RECEIPT";
    const created = await MargVoucherService.postVoucher(conn, {
      tenantId: guard.user.tenantId,
      companyId: body.companyId,
      voucherType,
      voucherDate: body.voucherDate ? new Date(body.voucherDate) : new Date(),
      voucherNo: body.voucherNo,
      ledgerId: body.ledgerId,
      ledgerName: body.ledgerName,
      billId: body.billId || null,
      billNo: body.billNo || "",
      allocations: Array.isArray(body.allocations) ? body.allocations : undefined,
      cashBankId: body.cashBankId,
      cashBankName: body.cashBankName,
      amount: Number(body.amount || 0),
      mode: body.mode || "CASH",
      referenceNo: body.referenceNo || "",
      narration: body.narration || "",
      userId: guard.user.id,
      idempotencyKey: body.idempotencyKey,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post voucher" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action as string | undefined;
    const guard = await guardApiRoute(req, {
      resourceType: "Payment",
      action: action === "CANCEL" ? "cancel" : "update",
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const Voucher = getMargVoucherModel(conn);
    const existing = await Voucher.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!existing) return NextResponse.json({ error: "Voucher not found" }, { status: 404 });

    if (action === "CANCEL") {
      const cancelled = await MargVoucherService.cancelVoucher(conn, {
        tenantId: guard.user.tenantId,
        companyId: String(existing.companyId || body.companyId || ""),
        voucherId: String(existing._id),
        userId: guard.user.id,
        reason: body.reason,
      });
      return NextResponse.json({ data: cancelled });
    }

    if (existing.status === "POSTED" && body.amount !== undefined && Number(body.amount) !== existing.amount) {
      return NextResponse.json(
        { error: "Posted voucher amount cannot be edited directly. Cancel & re-enter." },
        { status: 400 }
      );
    }

    if (body.mode) existing.mode = body.mode;
    if (body.referenceNo !== undefined) existing.referenceNo = body.referenceNo;
    if (body.narration !== undefined) existing.narration = body.narration;
    await existing.save();
    return NextResponse.json({ data: existing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update voucher" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const existing = await Voucher.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ ok: true });

  if ((existing.status || "POSTED") === "POSTED") {
    return NextResponse.json(
      { error: "Posted vouchers cannot be hard-deleted. Use CANCEL to reverse journal & balances." },
      { status: 400 }
    );
  }

  await Voucher.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
