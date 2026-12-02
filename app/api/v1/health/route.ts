import { NextResponse } from "next/server";
import { getCoreConnection, getTelemetryConnection } from "@/lib/db/mongoose";

export async function GET() {
  const result: {
    ok: boolean;
    databases: {
      emp_core: "connected" | "error";
      emp_telemetry: "connected" | "error";
    };
    timestamp: string;
    error?: string;
  } = {
    ok: false,
    databases: {
      emp_core: "error",
      emp_telemetry: "error",
    },
    timestamp: new Date().toISOString(),
  };

  try {
    const [core, telemetry] = await Promise.all([
      getCoreConnection(),
      getTelemetryConnection(),
    ]);

    if (core.readyState === 1) result.databases.emp_core = "connected";
    if (telemetry.readyState === 1) result.databases.emp_telemetry = "connected";

    result.ok =
      result.databases.emp_core === "connected" &&
      result.databases.emp_telemetry === "connected";

    return NextResponse.json(result, { status: result.ok ? 200 : 503 });
  } catch (err) {
    result.error = err instanceof Error ? err.message : "Database connection failed";
    return NextResponse.json(result, { status: 503 });
  }
}
