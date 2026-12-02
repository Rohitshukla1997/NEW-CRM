"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogOut, User } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DashboardSidebar } from "@/components/sidebar-02/app-sidebar";
import { DashboardBreadcrumbs } from "@/components/dashboard-breadcrumbs";
import type { SessionUser } from "@/types/auth.types";

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/me")
      .then(async (res) => {
        if (!res.ok) {
          router.push("/");
          return;
        }
        const data = (await res.json()) as { user?: SessionUser };
        if (active && data.user) {
          setUser(data.user);
        }
      })
      .catch(() => {
        // Keep shell mounted on transient network errors
      });

    return () => {
      active = false;
    };
  }, [router]);

  const displayName = user?.name ?? "Loading...";
  const initials = displayName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleLogout = async () => {
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors on logout
    }
    toast.success("Logged out successfully");
    router.push("/");
  };

  return (
    <SidebarProvider>
      <DashboardSidebar user={user} />
      <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
        <header className="h-16 bg-[#1e2330] border-b border-slate-800 px-4 sticky top-0 z-20 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center min-w-0">
            <SidebarTrigger className="-ml-1 hover:bg-slate-800 hover:text-white transition-colors text-slate-300" />
            <Separator
              orientation="vertical"
              className="mr-3 ml-2 h-6 bg-slate-700"
            />
            <DashboardBreadcrumbs />
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <Badge
                variant="outline"
                className="hidden sm:inline-flex border-slate-700 bg-slate-800/80 text-slate-200 text-xs font-medium"
              >
                {user.roleTitle} &middot; {user.department}
              </Badge>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open user menu"
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2874f0]"
                  />
                }
              >
                <Avatar className="h-9 w-9 rounded-full border border-slate-700 shadow-md cursor-pointer">
                  <AvatarFallback className="bg-[#2874f0] text-white text-xs font-semibold">
                    {initials || "AU"}
                  </AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-60 bg-[#1e2330] border-slate-800 text-slate-200"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        My Account
                      </p>
                      <p className="text-sm font-semibold text-white truncate">
                        {displayName}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {user?.email ?? ""}
                      </p>
                      {user && (
                        <p className="text-[11px] text-[#60a5fa] font-medium truncate">
                          {user.roleTitle} ({user.department})
                        </p>
                      )}
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator className="bg-slate-800" />
                <DropdownMenuItem
                  onClick={() => router.push("/dashboard/settings")}
                  className="focus:bg-slate-800 focus:text-white cursor-pointer"
                >
                  <User className="mr-2 h-4 w-4 text-slate-400" />
                  Profile &amp; Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-slate-800" />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-red-400 focus:bg-red-500/10 focus:text-red-400 cursor-pointer"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 bg-slate-50/70">
          <Suspense
            fallback={
              <div className="p-4 text-sm text-slate-500">Loading...</div>
            }
          >
            {children}
          </Suspense>
        </main>
      </div>
    </SidebarProvider>
  );
}
