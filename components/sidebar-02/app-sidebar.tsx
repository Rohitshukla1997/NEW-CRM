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
  Headset,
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
    id: "leads",
    title: "Leads & Pipeline",
    icon: <Target className="h-4 w-4" />,
    link: "/dashboard/leads",
    subs: [
      { id: "leads_clients", title: "Client Information", link: "/dashboard/leads/clients" },
      { id: "leads_generation", title: "Lead Generation", link: "/dashboard/leads" },
      { id: "leads_appointments", title: "Appointment Meeting", link: "/dashboard/leads/appointments" },
      { id: "leads_confirmations", title: "Client Confirmation", link: "/dashboard/leads/confirmations" },
      { id: "leads_technicians", title: "Technician", link: "/dashboard/leads/technicians" },
      { id: "leads_social", title: "Connect Social Media", link: "/dashboard/leads/social" },
    ],
  },
  {
    id: "deals",
    title: "Accounts & Deals",
    icon: <Briefcase className="h-4 w-4" />,
    link: "/dashboard/deals/company",
    subs: [
      { id: "marg_company", title: "1. Company Creation", link: "/dashboard/deals/company" },
      { id: "marg_sales_bill", title: "2. Sales Bill", link: "/dashboard/deals/sales-bill" },
      { id: "marg_purchase_bill", title: "3. Purchase Bill", link: "/dashboard/deals/purchase-bill" },
      { id: "marg_item_master", title: "4. Item Master (Inventory)", link: "/dashboard/deals/item-master" },
      { id: "marg_receipt", title: "5. Receipt (Received)", link: "/dashboard/deals/receipt" },
      { id: "marg_payment", title: "6. Payment (Debit)", link: "/dashboard/deals/payment" },
      { id: "marg_cash_bank", title: "7. Cash & Bank", link: "/dashboard/deals/cash-bank" },
      { id: "marg_ledger_create", title: "8. Ledger Creation", link: "/dashboard/deals/ledger-creation" },
      { id: "marg_ledger_list", title: "9. Ledger Account Listing", link: "/dashboard/deals/ledger-listing" },
      { id: "marg_sales_book", title: "10. Sales Book", link: "/dashboard/deals/sales-book" },
      { id: "marg_returns", title: "11. Purchase & Sales Return", link: "/dashboard/deals/returns" },
      { id: "marg_contra", title: "12. Contra (Cash ↔ Bank)", link: "/dashboard/deals/contra" },
      { id: "marg_proforma", title: "13. Proforma / Quotation", link: "/dashboard/deals/proforma" },
    ],
  },
  {
    id: "tasks",
    title: "Task Management System",
    icon: <CheckSquare className="h-4 w-4" />,
    link: "/dashboard/tasks/self",
    subs: [
      { title: "Self Task Assign", link: "/dashboard/tasks/self" },
      { title: "Project Sections", link: "/dashboard/tasks/projects" },
      { title: "GitHub Push/Pull Logs", link: "/dashboard/tasks/github" },
      { title: "To-Do List", link: "/dashboard/tasks/todos" },
    ],
  },
  {
    id: "orders",
    title: "Orders & Inventory",
    icon: <ShoppingCart className="h-4 w-4" />,
    link: "/dashboard/orders",
    subs: [
      { id: "orders_form_builder", title: "Form Builder", link: "/dashboard/orders/form-builder" },
      { id: "orders_inventory_types", title: "Inventory Type", link: "/dashboard/orders/inventory-types" },
      { id: "orders_product_list", title: "Product List", link: "/dashboard/orders" },
      { id: "orders_product_billing", title: "Product Billing", link: "/dashboard/orders/billing" },
      { id: "orders_defective", title: "Defective Inventory", link: "/dashboard/orders/defective" },
      { id: "orders_product_types", title: "Product Type", link: "/dashboard/orders/product-types" },
      { id: "orders_shopify", title: "Shopify Integration", link: "/dashboard/orders/shopify" },
      { id: "orders_analytics", title: "Product Sales Analytics", link: "/dashboard/orders/analytics" },
      { id: "orders_expenses", title: "Branch Expenses", link: "/dashboard/orders/expenses" },
      { id: "orders_financial", title: "Financial Reports", link: "/dashboard/orders/financial-reports" },
      { id: "orders_clients", title: "Client Information", link: "/dashboard/orders/clients" },
      { id: "orders_vendors", title: "Vendor Management", link: "/dashboard/orders/vendors" },
      { id: "orders_vendor_billing", title: "Purchase Orders / Billing", link: "/dashboard/orders/vendor-billing" },
    ],
  },
  {
    id: "hrms_v2",
    title: "HRMS V2",
    icon: <Layers className="h-4 w-4" />,
    link: "/dashboard/hrms",
    subs: [
      { title: "HRMS Dashboard", link: "/dashboard/hrms" },
      { title: "Manual Attendance", link: "/dashboard/hrms/attendance/manual" },
      { title: "Attendance Management", link: "/dashboard/hrms/attendance" },
      { title: "Attendance Policies V2", link: "/dashboard/hrms/attendance/policies" },
      { title: "Employee Roster V2", link: "/dashboard/hrms/attendance/roster" },
      { title: "Attendance Reports", link: "/dashboard/hrms/attendance/reports" },
      { title: "Leave Management", link: "/dashboard/hrms/leaves" },
      { title: "Leave Policies & Versioning", link: "/dashboard/hrms/leaves/policies" },
      { title: "Holiday Calendar", link: "/dashboard/hrms/holidays" },
      { title: "Salary Structure V2", link: "/dashboard/hrms/payroll/structures" },
      { title: "Payroll Tracker V2", link: "/dashboard/hrms/payroll" },
      { title: "Payslips", link: "/dashboard/hrms/payroll/payslips" },
      { title: "HR Analytics", link: "/dashboard/hrms/analytics" },
    ],
  },
  {
    id: "helpdesk",
    title: "Helpdesk",
    icon: <Headset className="h-4 w-4" />,
    link: "/dashboard/helpdesk",
    subs: [
      { id: "hd_tickets", title: "Ticket Management", link: "/dashboard/helpdesk" },
      { id: "hd_categories", title: "Category Master", link: "/dashboard/helpdesk/categories" },
      { id: "hd_customers", title: "Customer Management", link: "/dashboard/helpdesk/customers" },
      { id: "hd_insights", title: "Insights & Reporting", link: "/dashboard/helpdesk/insights" },
    ],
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
    if (routeId === "hrms_v2") return true;
    if (routeId === "tasks") return true;
    if (routeId === "leads") return true;
    if (routeId === "orders") return true;
    if (routeId === "helpdesk") return true;
    if (routeId === "deals") return true;
    if (routeId === "managers" && (user.hierarchyLevel ?? 7) <= 4) return true;
    if (routeId === "members" && (user.hierarchyLevel ?? 7) <= 6) return true;
    return user.allowedModules?.includes(routeId) ?? false;
  };

  const userLevel = Number(user?.hierarchyLevel ?? 7);
  const isLevel4DeptHead = userLevel === 4;

  const canAccessOrderSub = (subId?: string): boolean => {
    if (!subId) return true;
    if (subId === "orders_form_builder" || subId === "orders_inventory_types") return userLevel === 0;
    if (subId === "orders_shopify") return userLevel === 3 || userLevel === 4;
    if (subId === "orders_analytics" || subId === "orders_expenses" || subId === "orders_financial") return userLevel <= 4;
    if (subId === "orders_clients") return userLevel <= 6;
    if (subId === "orders_vendors" || subId === "orders_vendor_billing") return userLevel <= 5;
    return true;
  };

  const filterScopedSubs = (route: Route): Route => {
    if (route.id === "leads" && route.subs) {
      return {
        ...route,
        subs: route.subs.filter((sub) => sub.id !== "leads_social" || isLevel4DeptHead),
      };
    }
    if (route.id === "orders" && route.subs) {
      return {
        ...route,
        subs: route.subs.filter((sub) => canAccessOrderSub(sub.id)),
      };
    }
    return route;
  };

  const visibleRoutes = (
    isSuperAdmin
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
        : allCrmRoutes
  ).map(filterScopedSubs);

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
