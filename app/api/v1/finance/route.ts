import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getJournalEntryModel } from "@/models/Phase3";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateJournalSchema = z.object({
  description: z.string().min(3),
  debitAccount: z.string().min(2),
  creditAccount: z.string().min(2),
  amount: z.number().min(1),
  costCenter: z.string().default("HQ"),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Journal",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const JournalEntry = getJournalEntryModel(conn);

  const count = await JournalEntry.countDocuments({ tenantId: guard.user.tenantId });
  if (count === 0) {
    await JournalEntry.insertMany([
      {
        tenantId: guard.user.tenantId,
        journalNumber: "JRN-4001",
        description: "Sales Invoice Recognition (Direct B2B)",
        debitAccount: "1200 Accounts Receivable",
        creditAccount: "4000 Sales Revenue",
        amount: 294000,
        costCenter: "Mumbai HQ",
      },
      {
        tenantId: guard.user.tenantId,
        journalNumber: "JRN-4002",
        description: "Hardware Inventory COGS Posting",
        debitAccount: "5000 Cost of Goods Sold",
        creditAccount: "1400 Inventory Asset",
        amount: 312000,
        costCenter: "Mumbai HQ",
      },
    ]);
  }

  const journals = await JournalEntry.find({ tenantId: guard.user.tenantId })
    .sort({ postedAt: -1 })
    .lean();

  const totalPosted = journals.reduce((s, j) => s + j.amount, 0);
  return NextResponse.json({ data: journals, meta: { totalPosted } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateJournalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid journal entry" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Journal",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const JournalEntry = getJournalEntryModel(conn);
  const count = await JournalEntry.countDocuments({ tenantId: guard.user.tenantId });

  const created = await JournalEntry.create({
    tenantId: guard.user.tenantId,
    journalNumber: `JRN-${4001 + count}`,
    ...parsed.data,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
