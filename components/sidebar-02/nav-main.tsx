"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export interface RouteSub {
  id?: string;
  title: string;
  icon?: ReactNode;
  link: string;
}

export interface Route {
  id: string;
  title: string;
  icon?: ReactNode;
  link: string;
  subs?: RouteSub[];
}

export function DashboardNavigation({ routes }: { routes: Route[] }) {
  const pathname = usePathname();
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const route of routes) {
      if (route.subs?.some((sub) => pathname.startsWith(sub.link))) {
        initial[route.id] = true;
      }
    }
    return initial;
  });

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <SidebarGroup className="p-0">
      <SidebarMenu className="gap-1">
        {routes.map((route) => {
          const hasSubs = Boolean(route.subs && route.subs.length > 0);
          const isSubActive = Boolean(
            route.subs?.some(
              (sub) =>
                pathname === sub.link || pathname.startsWith(`${sub.link}/`)
            )
          );
          const isActive =
            route.link === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(route.link);
          const isOpen = openGroups[route.id] ?? isSubActive;

          if (hasSubs && !isCollapsed) {
            return (
              <Collapsible
                key={route.id}
                open={isOpen}
                onOpenChange={() => toggleGroup(route.id)}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger
                    render={
                      <SidebarMenuButton
                        size="lg"
                        tooltip={route.title}
                        className={cn(
                          "rounded-lg px-3 py-2.5 gap-3 transition-colors h-auto",
                          isOpen || isSubActive
                            ? "bg-sidebar-muted text-white hover:bg-sidebar-muted hover:text-white"
                            : "text-slate-400 hover:bg-sidebar-muted hover:text-white"
                        )}
                      />
                    }
                  >
                    <span className="shrink-0">{route.icon}</span>
                    <span className="flex-1 truncate text-sm font-medium">
                      {route.title}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <SidebarMenuSub className="border-slate-700/80 ml-4 mt-1 space-y-0.5">
                      {route.subs?.map((sub) => {
                        const hasMoreSpecificMatch = route.subs?.some(
                          (other) =>
                            other.link !== sub.link &&
                            other.link.startsWith(`${sub.link}/`) &&
                            (pathname === other.link ||
                              pathname.startsWith(`${other.link}/`))
                        );
                        const subActive =
                          !hasMoreSpecificMatch &&
                          (pathname === sub.link ||
                            pathname.startsWith(`${sub.link}/`));
                        return (
                          <SidebarMenuSubItem key={sub.link}>
                            <SidebarMenuSubButton
                              render={<Link href={sub.link} />}
                              isActive={subActive}
                              className={cn(
                                "rounded-lg px-3 py-2 text-xs font-medium transition-colors gap-2",
                                subActive
                                  ? "bg-white text-slate-900 font-semibold hover:bg-white hover:text-slate-900"
                                  : "text-slate-400 hover:bg-white/10 hover:text-white"
                              )}
                            >
                              {sub.icon && (
                                <span className="shrink-0">{sub.icon}</span>
                              )}
                              <span className="truncate">{sub.title}</span>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        );
                      })}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            );
          }

          const targetLink =
            hasSubs && route.subs?.[0] ? route.subs[0].link : route.link;

          return (
            <SidebarMenuItem key={route.id}>
              <SidebarMenuButton
                render={<Link href={targetLink} />}
                size="lg"
                isActive={isActive}
                tooltip={route.title}
                className={cn(
                  "rounded-lg transition-colors h-auto",
                  isCollapsed ? "justify-center px-2 py-2.5" : "px-3 py-2.5 gap-3",
                  isActive
                    ? "bg-sidebar-muted text-white hover:bg-sidebar-muted hover:text-white"
                    : "text-slate-400 hover:bg-sidebar-muted hover:text-white"
                )}
              >
                <span className="shrink-0">{route.icon}</span>
                {!isCollapsed && (
                  <span className="truncate text-sm font-medium">
                    {route.title}
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
