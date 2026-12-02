import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getQrCheckpointModel, getScanLogModel } from "@/models/Task";
import { guardApiRoute } from "@/lib/auth/policy";

const QrActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("checkpoint"),
    code: z.string().min(2),
    locationName: z.string().min(2),
    questions: z.array(z.string()).default(["Site condition OK?"]),
  }),
  z.object({
    kind: z.literal("scan"),
    checkpointCode: z.string().min(2),
    locationName: z.string().min(2),
    lat: z.number().optional(),
    lng: z.number().optional(),
    notes: z.string().default("Checkpoint verified"),
  }),
]);

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "QrCheckpoint",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const QrCheckpoint = getQrCheckpointModel(conn);
  const ScanLog = getScanLogModel(conn);

  const [checkpoints, scans] = await Promise.all([
    QrCheckpoint.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    ScanLog.find({ tenantId: guard.user.tenantId }).sort({ scannedAt: -1 }).limit(20).lean(),
  ]);

  return NextResponse.json({ data: { checkpoints, scans } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = QrActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid QR payload" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "QrCheckpoint",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();

  if (parsed.data.kind === "checkpoint") {
    const QrCheckpoint = getQrCheckpointModel(conn);
    const created = await QrCheckpoint.create({
      tenantId: guard.user.tenantId,
      code: parsed.data.code.toUpperCase().trim(),
      locationName: parsed.data.locationName.trim(),
      questions: parsed.data.questions,
      isActive: true,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  const ScanLog = getScanLogModel(conn);
  const scan = await ScanLog.create({
    tenantId: guard.user.tenantId,
    checkpointCode: parsed.data.checkpointCode.toUpperCase().trim(),
    locationName: parsed.data.locationName.trim(),
    scannedBy: guard.user.name,
    lat: parsed.data.lat,
    lng: parsed.data.lng,
    notes: parsed.data.notes,
  });

  return NextResponse.json({ data: scan }, { status: 201 });
}
