import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";
import { getMargJournalLineModel, getMargJournalModel } from "@/models/MargAccounting";
import { MargPostingEngine } from "@/lib/marg/posting-engine";

const CreateJournalSchema = z.object({
  companyId: z.string().min(1),
  voucherDate: z.string().optional(),
  voucherType: z
    .enum(["JOURNAL", "OPENING_BALANCE", "ADJUSTMENT", "DEBIT_NOTE", "CREDIT_NOTE"])
    .optional(),
  narration: z.string().optional(),
  idempotencyKey: z.string().optional(),
  lines: z
    .array(
      z.object({
        accountId: z.string().min(1),
        accountName: z.string().optional(),
        partyId: z.string().nullable().optional(),
        debit: z.number().min(0),
        credit: z.number().min(0),
        narration: z.string().optional(),
      })
    )
    .min(2),
});

const ReverseJournalSchema = z.object({
  companyId: z.string().min(1),
  journalId: z.string().min(1),
  reason: z.string().optional(),
  reversalDate: z.string().optional(),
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

    const journals = await getMargJournalModel(conn)
      .find({ tenantId: guard.user.tenantId, companyId })
      .sort({ voucherDate: -1, createdAt: -1 })
      .limit(200)
      .lean();

    const journalIds = journals.map((j) => j._id);
    const lines = await getMargJournalLineModel(conn)
      .find({ journalId: { $in: journalIds } })
      .lean();

    const linesByJournal = new Map<string, typeof lines>();
    for (const l of lines) {
      const k = String(l.journalId);
      linesByJournal.set(k, [...(linesByJournal.get(k) || []), l]);
    }

    const data = journals.map((j) => ({
      ...j,
      lines: linesByJournal.get(String(j._id)) || [],
    }));

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load journals" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
    if (!guard.ok) return guard.response;

    const parsed = CreateJournalSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid journal" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: parsed.data.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const result = await MargPostingEngine.postManualJournal(conn, {
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      voucherType: parsed.data.voucherType || "JOURNAL",
      voucherDate: parsed.data.voucherDate ? new Date(parsed.data.voucherDate) : new Date(),
      sourceDocType: "MANUAL",
      narration: parsed.data.narration || "",
      createdById: guard.user.id,
      idempotencyKey: parsed.data.idempotencyKey,
      lines: parsed.data.lines,
    });

    return NextResponse.json({ data: result }, { status: result.idempotentHit ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post journal" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
    if (!guard.ok) return guard.response;

    const parsed = ReverseJournalSchema.safeParse(await req.json());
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

    const result = await MargPostingEngine.reverseJournal(conn, {
      tenantId: guard.user.tenantId,
      companyId: parsed.data.companyId,
      journalId: parsed.data.journalId,
      reversedById: guard.user.id,
      reason: parsed.data.reason,
      reversalDate: parsed.data.reversalDate ? new Date(parsed.data.reversalDate) : new Date(),
    });

    return NextResponse.json({ data: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reverse journal" },
      { status: 400 }
    );
  }
}
