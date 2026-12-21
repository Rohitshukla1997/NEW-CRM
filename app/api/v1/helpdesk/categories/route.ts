import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCategoryModel } from "@/models/HelpdeskCategory";

const CategorySchema = z.object({
  name: z.string().min(2, "Category name is required"),
  description: z.string().optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const data = await getHelpdeskCategoryModel(conn)
      .find({ tenantId: guard.user.tenantId })
      .sort({ name: 1 })
      .lean();

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load categories" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const parsed = CategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid category" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const created = await getHelpdeskCategoryModel(conn).create({
      tenantId: guard.user.tenantId,
      ...parsed.data,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create category" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const { id, ...rest } = body;
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const parsed = CategorySchema.partial().safeParse(rest);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const updated = await getHelpdeskCategoryModel(conn)
      .findOneAndUpdate(
        { _id: id, tenantId: guard.user.tenantId },
        { $set: parsed.data },
        { returnDocument: "after" }
      )
      .lean();

    return NextResponse.json({ data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update category" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
    if (!guard.ok) return guard.response;

    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const conn = await getCoreConnection();
    await getHelpdeskCategoryModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete category" },
      { status: 500 }
    );
  }
}
