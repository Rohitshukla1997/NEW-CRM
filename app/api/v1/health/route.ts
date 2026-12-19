import { NextResponse } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";

export async function GET() {
  const result: {
    ok: boolean;
    databases: {
      emp_core: "connected" | "error";
    };
    timestamp: string;
    error?: string;
  } = {
    ok: false,
    databases: {
      emp_core: "error",
    },
    timestamp: new Date().toISOString(),
  };

  try {
    const core = await getCoreConnection();
    if (core.readyState === 1) result.databases.emp_core = "connected";
    result.ok = result.databases.emp_core === "connected";
    return NextResponse.json(result, { status: result.ok ? 200 : 503 });
  } catch (err) {
    result.error = err instanceof Error ? err.message : "Database connection failed";
    return NextResponse.json(result, { status: 503 });
  }
}
