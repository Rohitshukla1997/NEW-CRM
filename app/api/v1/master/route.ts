import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getHolidayModel, getNumberSequenceModel } from "@/models/MasterSetting";
import { guardApiRoute } from "@/lib/auth/policy";

const MasterActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("holiday"),
    name: z.string().min(2),
    date: z.string().min(8),
    type: z.enum(["NATIONAL", "COMPANY", "REGIONAL"]).default("COMPANY"),
  }),
  z.object({
    kind: z.literal("sequence"),
    docType: z.string().min(2),
    prefix: z.string().min(1).max(10),
    nextNumber: z.number().int().min(1),
    padding: z.number().int().min(2).max(8).default(4),
  }),
]);

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "MasterData",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Holiday = getHolidayModel(conn);
  const NumberSequence = getNumberSequenceModel(conn);

  // Seed default sequences if none exist yet
  const seqCount = await NumberSequence.countDocuments({
    tenantId: guard.user.tenantId,
  });
  if (seqCount === 0) {
    await NumberSequence.insertMany([
      { tenantId: guard.user.tenantId, docType: "LEAD", prefix: "LD-", nextNumber: 1050, padding: 4 },
      { tenantId: guard.user.tenantId, docType: "INVOICE", prefix: "INV-", nextNumber: 1001, padding: 5 },
      { tenantId: guard.user.tenantId, docType: "ORDER", prefix: "ORD-", nextNumber: 2001, padding: 5 },
    ]);
  }

  const [holidays, sequences] = await Promise.all([
    Holiday.find({ tenantId: guard.user.tenantId }).sort({ date: 1 }).lean(),
    NumberSequence.find({ tenantId: guard.user.tenantId }).sort({ docType: 1 }).lean(),
  ]);

  return NextResponse.json({ data: { holidays, sequences } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = MasterActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid master data" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "MasterData",
    action: "configure",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();

  if (parsed.data.kind === "holiday") {
    const Holiday = getHolidayModel(conn);
    const created = await Holiday.create({
      tenantId: guard.user.tenantId,
      name: parsed.data.name.trim(),
      date: parsed.data.date,
      type: parsed.data.type,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  const NumberSequence = getNumberSequenceModel(conn);
  const updated = await NumberSequence.findOneAndUpdate(
    {
      tenantId: guard.user.tenantId,
      docType: parsed.data.docType.toUpperCase().trim(),
    },
    {
      $set: {
        prefix: parsed.data.prefix.toUpperCase().trim(),
        nextNumber: parsed.data.nextNumber,
        padding: parsed.data.padding,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  return NextResponse.json({ data: updated }, { status: 201 });
}
