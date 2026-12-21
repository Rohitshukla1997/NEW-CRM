"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

interface DashboardBreadcrumbsProps {
  labelOverrides?: Record<string, string>;
}

function formatSlug(slug: string, overrides?: Record<string, string>) {
  if (overrides?.[slug]) return overrides[slug];
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function DashboardBreadcrumbs({
  labelOverrides = {
    dashboard: "Dashboard",
    superadmin: "SuperAdmin",
    executives: "Director Setup",
    "admin-setup": "Admin Setup",
    managers: "Manager Setup",
    members: "Member Management",
    org: "Org Structure",
    view: "Organization Tree",
    policies: "Policies & Simulator",
    audit: "Audit Logs",
    leads: "Leads",
    deals: "Deals Pipeline",
    tasks: "Tasks & QR",
    orders: "Orders & Inventory",
    billing: "GST Billing",
    support: "Installations & Support",
    hrms: "HRMS",
    employees: "Employee Management",
    attendance: "Attendance Management",
    manual: "Manual Attendance",
    roster: "Employee Roster",
    leaves: "Leave Management",
    holidays: "Holiday Calendar",
    payroll: "Payroll Processing",
    structures: "Salary Structures",
    payslips: "Payslips",
    "self-service": "My Self-Service",
    analytics: "HR Analytics",
    notifications: "HR Notifications",
    procurement: "Procurement & Expenses",
    finance: "General Ledger",
    telemetry: "GPS Telemetry & SaaS",
    engineering: "Engineering & GitHub",
    legal: "Legal & Workflows",
    portal: "External Portal",
    contacts: "Contacts",
    reports: "Reports",
    settings: "Master Settings",
    helpdesk: "Helpdesk",
    categories: "Category Master",
    customers: "Customer Management",
    insights: "Insights & Reporting",
  },
}: DashboardBreadcrumbsProps) {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const [dynamicLabels, setDynamicLabels] = useState<Record<string, string>>({});

  useEffect(() => {
    const reserved = new Set(["categories", "customers", "insights"]);
    const isTicketDetail =
      segments[0] === "dashboard" &&
      segments[1] === "helpdesk" &&
      segments[2] &&
      !reserved.has(segments[2]);

    if (!isTicketDetail) return;
    const ticketKey = segments[2];
    if (dynamicLabels[ticketKey]) return;

    let cancelled = false;
    fetch(`/api/v1/helpdesk/tickets/${encodeURIComponent(ticketKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json?.ticket?.subject) {
          setDynamicLabels((prev) => ({ ...prev, [ticketKey]: json.ticket.subject }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pathname, segments, dynamicLabels]);

  if (segments.length === 0) return null;

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, index) => {
          const href = "/" + segments.slice(0, index + 1).join("/");
          const isLast = index === segments.length - 1;
          const label = dynamicLabels[segment] || formatSlug(segment, labelOverrides);

          return (
            <Fragment key={href}>
              <BreadcrumbItem>
                {isLast ? (
                  <BreadcrumbPage className="text-sm font-semibold text-slate-200">
                    {label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    render={<Link href={href} />}
                    className="text-sm text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    {label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!isLast && <BreadcrumbSeparator className="text-slate-600" />}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
