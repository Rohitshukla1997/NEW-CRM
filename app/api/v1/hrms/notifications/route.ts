import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { MarkNotificationsReadSchema } from "@/lib/hrms/dto/phase6.dto";
import { getHRNotificationModel } from "@/models/hrms/HrOperations";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "HRNotification",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const HRNotification = getHRNotificationModel(conn);

    const [notifications, unreadCount] = await Promise.all([
      HRNotification.find({
        tenantId: guard.user.tenantId,
        recipientUserId: guard.user.id,
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      HRNotification.countDocuments({
        tenantId: guard.user.tenantId,
        recipientUserId: guard.user.id,
        isRead: false,
      }),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load notifications";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "HRNotification",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = MarkNotificationsReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const HRNotification = getHRNotificationModel(conn);

    if (parsed.data.markAll) {
      await HRNotification.updateMany(
        {
          tenantId: guard.user.tenantId,
          recipientUserId: guard.user.id,
          isRead: false,
        },
        { $set: { isRead: true, readAt: new Date() } }
      );
    } else if (parsed.data.notificationId) {
      await HRNotification.updateOne(
        {
          _id: parsed.data.notificationId,
          tenantId: guard.user.tenantId,
          recipientUserId: guard.user.id,
        },
        { $set: { isRead: true, readAt: new Date() } }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update notifications";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
