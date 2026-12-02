import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getTelemetryConnection } from "@/lib/db/mongoose";
import { getTelemetryEventModel } from "@/models/Phase4";
import { guardApiRoute } from "@/lib/auth/policy";

const CreatePingSchema = z.object({
  deviceId: z.string().min(2),
  imei: z.string().min(5),
  vehicleOrAsset: z.string().min(2),
  lat: z.number(),
  lng: z.number(),
  speedKmh: z.number().min(0).default(0),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "TelemetryEvent",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const telemetryConn = await getTelemetryConnection();
  const TelemetryEvent = getTelemetryEventModel(telemetryConn);

  const count = await TelemetryEvent.countDocuments({
    tenantId: guard.user.tenantId,
  });
  if (count === 0) {
    await TelemetryEvent.insertMany([
      {
        tenantId: guard.user.tenantId,
        deviceId: "AIS140-MH01",
        imei: "867420051239801",
        vehicleOrAsset: "School Bus #12 (ParentsEye)",
        lat: 19.076,
        lng: 72.8777,
        speedKmh: 42,
        overspeedAlert: false,
      },
      {
        tenantId: guard.user.tenantId,
        deviceId: "PATROL-DL04",
        imei: "867420051239999",
        vehicleOrAsset: "Patrol Van #4 (e-Patrolling)",
        lat: 28.6139,
        lng: 77.209,
        speedKmh: 88,
        overspeedAlert: true,
      },
    ]);
  }

  const events = await TelemetryEvent.find({ tenantId: guard.user.tenantId })
    .sort({ recordedAt: -1 })
    .limit(25)
    .lean();

  return NextResponse.json({ data: events });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreatePingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid telemetry ping" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "TelemetryEvent",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const telemetryConn = await getTelemetryConnection();
  const TelemetryEvent = getTelemetryEventModel(telemetryConn);

  const created = await TelemetryEvent.create({
    tenantId: guard.user.tenantId,
    deviceId: parsed.data.deviceId.toUpperCase().trim(),
    imei: parsed.data.imei.trim(),
    vehicleOrAsset: parsed.data.vehicleOrAsset.trim(),
    lat: parsed.data.lat,
    lng: parsed.data.lng,
    speedKmh: parsed.data.speedKmh,
    overspeedAlert: parsed.data.speedKmh > 80,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
