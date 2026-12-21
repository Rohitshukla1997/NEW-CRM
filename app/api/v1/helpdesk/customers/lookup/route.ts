import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCustomerModel } from "@/models/Helpdesk";

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
    if (!guard.ok) return guard.response;

    const sp = req.nextUrl.searchParams;
    const search = sp.get("search")?.trim() || "";
    const limit = Math.min(20, Math.max(1, Number(sp.get("limit") || 8)));

    const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const conn = await getCoreConnection();
    const clients = await getHelpdeskCustomerModel(conn)
      .find(query)
      .select("_id name email phone notes")
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json({ success: true, count: clients.length, data: clients });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to lookup customers" },
      { status: 500 }
    );
  }
}
