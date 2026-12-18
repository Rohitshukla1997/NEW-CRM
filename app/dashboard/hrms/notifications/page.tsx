"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NotificationRow {
  _id: string;
  category: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export default function HrNotificationsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{
    notifications: NotificationRow[];
    unreadCount: number;
  }>({
    queryKey: ["hrms-notifications"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/notifications");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const markRead = async (payload: { notificationId?: string; markAll?: boolean }) => {
    try {
      const res = await fetch("/api/v1/hrms/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Failed");
      queryClient.invalidateQueries({ queryKey: ["hrms-notifications"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-self-service"] });
    } catch {
      toast.error("Failed to update notifications");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              HR Notifications
            </h1>
            <Badge variant="outline" className="text-[11px]">
              {data?.unreadCount ?? 0} unread
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Alerts for leaves, attendance corrections, rosters, holidays, payroll releases, and HR requests.
          </p>
        </div>

        {(data?.unreadCount ?? 0) > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => markRead({ markAll: true })}
            className="h-9"
          >
            <CheckCheck className="h-3.5 w-3.5 mr-1.5" />
            Mark All Read
          </Button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {isLoading ? (
          <p className="p-8 text-center text-xs text-slate-400">
            Loading notifications...
          </p>
        ) : (data?.notifications ?? []).length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            You&apos;re all caught up — no HR notifications.
          </p>
        ) : (
          data?.notifications.map((n) => (
            <div
              key={n._id}
              className={`p-4 flex items-start justify-between gap-3 ${
                n.isRead ? "bg-white" : "bg-slate-50"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {n.category}
                  </Badge>
                  <span className="font-semibold text-sm text-slate-900">
                    {n.title}
                  </span>
                  {!n.isRead && (
                    <span className="h-2 w-2 rounded-full bg-slate-900" />
                  )}
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
              </div>
              {!n.isRead && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs shrink-0"
                  onClick={() => markRead({ notificationId: n._id })}
                >
                  Mark Read
                </Button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
