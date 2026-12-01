"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Target,
  BarChart3,
  Settings,
  Sparkles,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DashboardNavigation,
  type Route,
} from "@/components/sidebar-02/nav-main";

const crmRoutes: Route[] = [
  {
    id: "overview",
    title: "Dashboard",
    icon: <LayoutDashboard className="h-4 w-4" />,
    link: "/dashboard",
  },
  {
    id: "leads",
    title: "Leads & Pipeline",
    icon: <Target className="h-4 w-4" />,
    link: "/dashboard/leads",
    subs: [
      { title: "All Leads", link: "/dashboard/leads" },
      { title: "Deals Pipeline", link: "/dashboard/deals" },
    ],
  },
  {
    id: "contacts",
    title: "Contacts",
    icon: <Users className="h-4 w-4" />,
    link: "/dashboard/contacts",
  },
  {
    id: "accounts",
    title: "Accounts",
    icon: <Briefcase className="h-4 w-4" />,
    link: "/dashboard/deals",
  },
  {
    id: "analytics",
    title: "Revenue Reports",
    icon: <BarChart3 className="h-4 w-4" />,
    link: "/dashboard/reports",
  },
  {
    id: "settings",
    title: "Settings",
    icon: <Settings className="h-4 w-4" />,
    link: "/dashboard/settings",
  },
];

export function DashboardSidebar() {
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";

  return (
    <Sidebar
      collapsible="icon"
      className="bg-[#1e2330] text-white border-r border-[#2a3142] [&_[data-sidebar=sidebar]]:bg-[#1e2330] [&_[data-sidebar=sidebar]]:text-white"
    >
      <SidebarHeader className="md:pt-3.5 px-3 bg-[#1e2330]">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 overflow-hidden py-1"
        >
          <div className="h-[30px] w-[30px] shrink-0 rounded-lg bg-[#2874f0] flex items-center justify-center shadow-sm">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          {!isCollapsed && (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="font-semibold text-base tracking-tight text-white truncate"
            >
              NovaCRM
            </motion.span>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-4 px-2 py-4 bg-[#1e2330]">
        <DashboardNavigation routes={crmRoutes} />
      </SidebarContent>
    </Sidebar>
  );
}
