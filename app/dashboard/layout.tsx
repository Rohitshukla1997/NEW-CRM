"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogOut, User } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DashboardSidebar } from "@/components/sidebar-02/app-sidebar";
import { DashboardBreadcrumbs } from "@/components/dashboard-breadcrumbs";

interface AuthUser {
  name: string;
  email: string;
  role?: string;
}

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser>({
    name: "Admin User",
    email: "admin@novacrm.io",
    role: "Sales Director",
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem("crm_auth_user");
      if (stored) {
        const parsed = JSON.parse(stored) as AuthUser;
        if (parsed?.name) {
          setUser(parsed);
        }
      }
    } catch {
      // Fallback to default user
    }
  }, []);

  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleLogout = () => {
    try {
      localStorage.removeItem("crm_auth_user");
    } catch {
      // Ignore storage errors
    }
    toast.success("Logged out successfully");
    router.push("/");
  };

  return (
    <SidebarProvider>
      <DashboardSidebar />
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
              className="w-56 bg-[#1e2330] border-slate-800 text-slate-200"
            >
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    My Account
                  </p>
                  <p className="text-sm font-semibold text-white truncate">
                    {user.name}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {user.email}
                  </p>
                </div>
              </DropdownMenuLabel>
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
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 bg-slate-50/70">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}
