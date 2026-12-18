import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getInventoryClientModel,
  getInventoryVendorModel,
} from "@/models/InventorySuite";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind") || "client";
  const maxLevel = kind === "vendor" ? 5 : 6;
  const denied = requireMaxLevel(guard.user, maxLevel);
  if (denied) return denied;

  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "ALL").trim();

  const conn = await getCoreConnection();
  const scope = await resolveInventoryScope(conn, guard.user);
  const filter = buildInventoryScopeFilter(scope);

  if (kind === "vendor") {
    if (status && status !== "ALL") filter.status = status;
    if (search) {
      filter.$or = [
        { vendorName: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
        { vendorGSTIN: { $regex: search, $options: "i" } },
      ];
    }
    const Vendor = getInventoryVendorModel(conn);
    const [rows, total] = await Promise.all([
      Vendor.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Vendor.countDocuments(filter),
    ]);
    return NextResponse.json({ data: rows, meta: { total } });
  }

  if (status && status !== "ALL") filter.clientStatus = status;
  if (search) {
    filter.$or = [
      { clientName: { $regex: search, $options: "i" } },
      { phone: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { clientGSTIN: { $regex: search, $options: "i" } },
    ];
  }
  const Client = getInventoryClientModel(conn);
  const [rows, total] = await Promise.all([
    Client.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Client.countDocuments(filter),
  ]);
  return NextResponse.json({ data: rows, meta: { total } });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const kind = String(body?.kind || "client");
  const denied = requireMaxLevel(guard.user, kind === "vendor" ? 5 : 6);
  if (denied) return denied;

  const conn = await getCoreConnection();
  const orgUnitId =
    guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null;

  if (kind === "vendor") {
    const vendorName = String(body?.vendorName ?? "").trim();
    if (!vendorName) return NextResponse.json({ error: "Vendor name is required" }, { status: 400 });
    const created = await getInventoryVendorModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId,
      createdById: guard.user.id,
      vendorName,
      vendorGSTIN: String(body?.vendorGSTIN ?? "").trim().toUpperCase(),
      phone: String(body?.phone ?? "").trim(),
      email: String(body?.email ?? "").trim().toLowerCase(),
      address: String(body?.address ?? "").trim(),
      status: "ACTIVE",
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  const clientName = String(body?.clientName ?? "").trim();
  if (!clientName) return NextResponse.json({ error: "Client name is required" }, { status: 400 });
  const created = await getInventoryClientModel(conn).create({
    tenantId: guard.user.tenantId,
    orgUnitId,
    createdById: guard.user.id,
    clientName,
    phone: String(body?.phone ?? "").trim(),
    email: String(body?.email ?? "").trim().toLowerCase(),
    billingAddress: String(body?.billingAddress ?? "").trim(),
    clientGSTIN: String(body?.clientGSTIN ?? "").trim().toUpperCase(),
    clientStatus: "ACTIVE",
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const kind = String(body?.kind || "client");
  const id = String(body?.id || "");
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Valid id required" }, { status: 400 });

  const denied = requireMaxLevel(guard.user, kind === "vendor" ? 5 : 6);
  if (denied) return denied;

  const conn = await getCoreConnection();
  if (kind === "vendor") {
    const updated = await getInventoryVendorModel(conn).findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      {
        $set: {
          ...(body.vendorName ? { vendorName: String(body.vendorName).trim() } : {}),
          ...(body.status ? { status: body.status } : {}),
          ...(body.phone !== undefined ? { phone: String(body.phone).trim() } : {}),
          ...(body.vendorGSTIN !== undefined ? { vendorGSTIN: String(body.vendorGSTIN).trim().toUpperCase() } : {}),
        },
      },
      { returnDocument: "after" }
    );
    return NextResponse.json({ data: updated });
  }

  const updated = await getInventoryClientModel(conn).findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    {
      $set: {
        ...(body.clientName ? { clientName: String(body.clientName).trim() } : {}),
        ...(body.clientStatus ? { clientStatus: body.clientStatus } : {}),
        ...(body.phone !== undefined ? { phone: String(body.phone).trim() } : {}),
        ...(body.clientGSTIN !== undefined ? { clientGSTIN: String(body.clientGSTIN).trim().toUpperCase() } : {}),
      },
    },
    { returnDocument: "after" }
  );
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind") || "client";
  const id = searchParams.get("id") || "";
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Valid id required" }, { status: 400 });

  const conn = await getCoreConnection();
  if (kind === "vendor") {
    await getInventoryVendorModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  } else {
    await getInventoryClientModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  }
  return NextResponse.json({ ok: true });
}
