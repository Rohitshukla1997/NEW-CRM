import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardMargRoute } from "@/lib/marg/guard";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargReconciliationService } from "@/lib/marg/reconciliation.service";

const ReconcileSchema = z.object({
  companyId: z.string().min(1),
  id: z.string().min(1),
  status: z.enum(["CLEARED", "BOUNCED", "PENDING"]),
  bankDate: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const companyId = req.nextUrl.searchParams.get("companyId");
    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "list",
      permission: "bank.reconcile",
      companyId: companyId || undefined,
    });
    if (!guard.ok) return guard.response;
    const cashBankId = req.nextUrl.searchParams.get("cashBankId") || undefined;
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

    const data = await MargReconciliationService.listEntries(conn, guard.user.tenantId, companyId, cashBankId);
    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load reconciliation entries" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = ReconcileSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }
    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "update",
      permission: "bank.reconcile",
      companyId: parsed.data.companyId,
    });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: parsed.data.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const updated = await MargReconciliationService.reconcileEntry(conn, {
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      id: parsed.data.id,
      status: parsed.data.status,
      bankDate: parsed.data.bankDate ? new Date(parsed.data.bankDate) : undefined,
      notes: parsed.data.notes,
      userId: guard.user.id,
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reconcile entry" },
      { status: 400 }
    );
  }
}
