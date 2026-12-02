import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getSubscriptionModel } from "@/models/Phase4";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateSubSchema = z.object({
  customerName: z.string().min(2),
  planName: z.string().min(2),
  seatsOrDevices: z.number().int().min(1).default(10),
  mrrAmount: z.number().min(0),
  renewalDate: z.string().min(8),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Subscription",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Subscription = getSubscriptionModel(conn);

  const count = await Subscription.countDocuments({ tenantId: guard.user.tenantId });
  if (count === 0) {
    await Subscription.insertMany([
      {
        tenantId: guard.user.tenantId,
        customerName: "St. Xavier School Fleet",
        planName: "ParentsEye Pro (Annual)",
        seatsOrDevices: 35,
        mrrAmount: 4200,
        renewalDate: "2027-01-15",
        status: "EXPIRING_SOON",
      },
      {
        tenantId: guard.user.tenantId,
        customerName: "Apex Logistics",
        planName: "Credence Tracker Enterprise",
        seatsOrDevices: 120,
        mrrAmount: 14400,
        renewalDate: "2027-06-30",
        status: "ACTIVE",
      },
    ]);
  }

  const subs = await Subscription.find({ tenantId: guard.user.tenantId })
    .sort({ renewalDate: 1 })
    .lean();

  return NextResponse.json({ data: subs });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Subscription",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Subscription = getSubscriptionModel(conn);

  const created = await Subscription.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    status: "ACTIVE",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
