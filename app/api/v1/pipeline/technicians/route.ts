import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCrmTechnicianModel } from "@/models/CrmTechnician";

const TechnicianSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  mobile: z.string().min(5, "Mobile number is required"),
  email: z.string().optional().default(""),
  location: z.string().optional().default(""),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Lead", action: "list" });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const data = await getCrmTechnicianModel(conn)
      .find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch technicians" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Lead", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const parsed = TechnicianSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid technician data" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const created = await getCrmTechnicianModel(conn).create({
      tenantId: guard.user.tenantId,
      ...parsed.data,
      createdById: guard.user.id,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create technician" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Lead", action: "update" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const { id, ...rest } = body;
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const parsed = TechnicianSchema.partial().safeParse(rest);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const updated = await getCrmTechnicianModel(conn)
      .findOneAndUpdate(
        { _id: id, tenantId: guard.user.tenantId },
        { $set: parsed.data },
        { returnDocument: "after" }
      )
      .lean();

    return NextResponse.json({ data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update technician" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Lead", action: "delete" });
    if (!guard.ok) return guard.response;

    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const conn = await getCoreConnection();
    await getCrmTechnicianModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete technician" },
      { status: 500 }
    );
  }
}
