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
  Shield,
  Building2,
  ShieldCheck,
  FileSearch,
  CheckSquare,
  ShoppingCart,
  Receipt,
  Wrench,
  UserCheck,
  Truck,
  BookOpen,
  Radio,
  Code2,
  Scale,
  Globe,
  Crown,
  UserCog,
  UsersRound,
  Layers,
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
import type { SessionUser } from "@/types/auth.types";

const allCrmRoutes: Route[] = [
  {
    id: "overview",
    title: "Dashboard",
    icon: <LayoutDashboard className="h-4 w-4" />,
    link: "/dashboard",
  },
  {
    id: "master_setup",
    title: "Master Setup",
    icon: <Layers className="h-4 w-4" />,
    link: "/dashboard/superadmin/executives",
    subs: [
      {
        id: "executives",
        title: "Director Setup",
        icon: <Crown className="h-3.5 w-3.5" />,
        link: "/dashboard/superadmin/executives",
      },
      {
        id: "admin_setup",
        title: "Admin Setup",
        icon: <UserCog className="h-3.5 w-3.5" />,
        link: "/dashboard/admin-setup",
      },
      {
        id: "managers",
        title: "Manager Setup",
        icon: <UserCheck className="h-3.5 w-3.5" />,
        link: "/dashboard/managers",
      },
      {
        id: "members",
        title: "Member Management",
        icon: <UsersRound className="h-3.5 w-3.5" />,
        link: "/dashboard/members",
      },
      {
        id: "org",
        title: "Org Structure",
        icon: <Building2 className="h-3.5 w-3.5" />,
        link: "/dashboard/org",
      },
      {
        id: "audit",
        title: "Audit Logs",
        icon: <FileSearch className="h-4 w-4" />,
        link: "/dashboard/audit",
      },
    ],
  },
  {
    id: "policies",
    title: "Policies & Simulator",
    icon: <ShieldCheck className="h-4 w-4" />,
    link: "/dashboard/policies",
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
    id: "deals",
    title: "Accounts & Deals",
    icon: <Briefcase className="h-4 w-4" />,
    link: "/dashboard/deals",
  },
  {
    id: "tasks",
    title: "Tasks & QR",
    icon: <CheckSquare className="h-4 w-4" />,
    link: "/dashboard/tasks",
  },
  {
    id: "orders",
    title: "Orders & Inventory",
    icon: <ShoppingCart className="h-4 w-4" />,
    link: "/dashboard/orders",
  },
  {
    id: "billing",
    title: "GST Billing",
    icon: <Receipt className="h-4 w-4" />,
    link: "/dashboard/billing",
  },
  {
    id: "support",
    title: "Installations & Support",
    icon: <Wrench className="h-4 w-4" />,
    link: "/dashboard/support",
  },
  {
    id: "hr",
    title: "HRMS & Payroll",
    icon: <UserCheck className="h-4 w-4" />,
    link: "/dashboard/hr",
  },
  {
    id: "procurement",
    title: "Procurement & Expenses",
    icon: <Truck className="h-4 w-4" />,
    link: "/dashboard/procurement",
  },
  {
    id: "finance",
    title: "General Ledger",
    icon: <BookOpen className="h-4 w-4" />,
    link: "/dashboard/finance",
  },
  {
    id: "telemetry",
    title: "GPS Telemetry & SaaS",
    icon: <Radio className="h-4 w-4" />,
    link: "/dashboard/telemetry",
  },
  {
    id: "engineering",
    title: "Engineering & GitHub",
    icon: <Code2 className="h-4 w-4" />,
    link: "/dashboard/engineering",
  },
  {
    id: "legal",
    title: "Legal & Workflows",
    icon: <Scale className="h-4 w-4" />,
    link: "/dashboard/legal",
  },
  {
    id: "portal",
    title: "External Portal",
    icon: <Globe className="h-4 w-4" />,
    link: "/dashboard/portal",
  },
  {
    id: "reports",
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

export function DashboardSidebar({ user }: { user?: SessionUser | null }) {
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";

  const isSuperAdmin =
    user?.tier === "SUPERADMIN" || user?.roleCode === "SUPERADMIN";

  const canAccessRouteId = (routeId: string) => {
    if (!user) return true;
    if (routeId === "overview") return true;
    if (routeId === "managers" && (user.hierarchyLevel ?? 7) <= 4) return true;
    if (routeId === "members" && (user.hierarchyLevel ?? 7) <= 6) return true;
    return user.allowedModules?.includes(routeId) ?? false;
  };

  const visibleRoutes = isSuperAdmin
    ? allCrmRoutes
    : user?.allowedModules?.length
      ? allCrmRoutes
          .map((route) => {
            if (route.id === "master_setup" && route.subs) {
              const filteredSubs = route.subs.filter(
                (sub) => sub.id && canAccessRouteId(sub.id),
              );
              if (filteredSubs.length === 0) return null;
              return { ...route, subs: filteredSubs };
            }
            return canAccessRouteId(route.id) ? route : null;
          })
          .filter((r): r is Route => r !== null)
      : allCrmRoutes;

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
        <DashboardNavigation routes={visibleRoutes} />
      </SidebarContent>
    </Sidebar>
  );
}
