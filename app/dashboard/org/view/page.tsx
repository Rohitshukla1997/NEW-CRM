"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface OrgTreeUser {
  _id: string;
  name: string;
  email: string;
  mobile?: string;
  employeeId?: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  orgUnitName?: string;
  isActive: boolean;
  children: OrgTreeUser[];
}

interface OrgTreeDepartment {
  _id: string;
  name: string;
  companyId?: string | null;
  companyName?: string;
  heads: OrgTreeUser[];
}

interface OrgTreeCompany {
  _id: string;
  name: string;
  code: string;
  isActive: boolean;
  primaryCeo: OrgTreeUser | null;
  csuiteUsers: OrgTreeUser[];
  departments: OrgTreeDepartment[];
  employeeCount: number;
}

interface OrgTreeResponse {
  organizationName: string;
  directors: OrgTreeUser[];
  ceos: OrgTreeUser[];
  csuiteUsers: OrgTreeUser[];
  companies?: OrgTreeCompany[];
  departments: OrgTreeDepartment[];
}

const DEPT_PALETTES = [
  {
    pillBg: "bg-[#9370DB] text-white",
    pillCount: "bg-white/25 text-white",
    topBar: "bg-[#9370DB]",
    avatarBg: "bg-purple-100",
  },
  {
    pillBg: "bg-[#9BBF8A] text-white",
    pillCount: "bg-white/25 text-white",
    topBar: "bg-[#9BBF8A]",
    avatarBg: "bg-emerald-100",
  },
  {
    pillBg: "bg-[#F5A87E] text-white",
    pillCount: "bg-white/25 text-white",
    topBar: "bg-[#F5A87E]",
    avatarBg: "bg-orange-100",
  },
  {
    pillBg: "bg-[#4F86F7] text-white",
    pillCount: "bg-white/25 text-white",
    topBar: "bg-[#4F86F7]",
    avatarBg: "bg-blue-100",
  },
  {
    pillBg: "bg-[#38B2AC] text-white",
    pillCount: "bg-white/25 text-white",
    topBar: "bg-[#38B2AC]",
    avatarBg: "bg-teal-100",
  },
];

function getDicebearUrl(seed: string) {
  return `https://api.dicebear.com/11.x/voxel-art/svg?animation=true&seed=${encodeURIComponent(seed)}`;
}

function countSubtree(node: OrgTreeUser): number {
  return node.children.reduce((acc, c) => acc + 1 + countSubtree(c), 0);
}

function countDepartmentMembers(heads: OrgTreeUser[]): number {
  return heads.reduce((acc, h) => acc + 1 + countSubtree(h), 0);
}

function LevelConnector({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center">
      <div className="w-[2px] h-3 bg-slate-200" />
      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 shadow-2xs whitespace-nowrap">
        {label}
      </span>
      <div className="w-[2px] h-3 bg-slate-200" />
    </div>
  );
}

function getChildLevelLabel(parentLevel: number): string {
  if (parentLevel === 4) return "Level 5 · Manager";
  if (parentLevel === 5) return "Level 6 · Team Lead";
  if (parentLevel === 6) return "Level 7 · Staff";
  return `Level ${parentLevel + 1}`;
}

/**
 * Lays items out side by side under a shared parent. With more than one item
 * it draws a horizontal bar across the row tops with a stem into each item,
 * and with `joinBelow` a matching bar under the row so the next level hangs
 * from a single point.
 */
function BranchRow<T>({
  items,
  getKey,
  renderItem,
  itemClassName = "px-3",
  joinBelow = false,
}: {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  itemClassName?: string;
  joinBelow?: boolean;
}) {
  if (items.length === 0) return null;
  const isOnly = items.length === 1;

  return (
    <div className="flex items-stretch justify-center">
      {items.map((item, idx) => {
        const barPosition =
          idx === 0
            ? "left-1/2 right-0"
            : idx === items.length - 1
              ? "left-0 right-1/2"
              : "left-0 right-0";
        return (
          <div
            key={getKey(item)}
            className={`relative flex flex-col items-center ${itemClassName}`}
          >
            {!isOnly && (
              <>
                <div
                  className={`absolute top-0 h-[2px] bg-slate-200 ${barPosition}`}
                />
                <div className="w-[2px] h-4 shrink-0 bg-slate-200" />
              </>
            )}
            {renderItem(item, idx)}
            {joinBelow && !isOnly && (
              <>
                {/* Grows so cards of different heights still meet the bar. */}
                <div className="w-[2px] flex-1 min-h-4 bg-slate-200" />
                <div
                  className={`absolute bottom-0 h-[2px] bg-slate-200 ${barPosition}`}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

type ExecLevel = {
  key: string;
  label: string;
  users: OrgTreeUser[];
  badge: string;
  badgeClass: string;
  accentClass: string;
  avatarBgClass: string;
};

/** Card for the leadership levels (Director, CEO, C-Suite). */
function ExecCard({
  user,
  level,
  index,
}: {
  user: OrgTreeUser;
  level: ExecLevel;
  index: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -12, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.05, 0.25) }}
      whileHover={{
        y: -4,
        boxShadow: "0 18px 34px -12px rgba(15, 23, 42, 0.16)",
      }}
      className="relative mt-6 w-56 rounded-2xl bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] border border-slate-100 pt-8 pb-4 px-4 text-center"
    >
      <div
        className={`absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl ${level.accentClass}`}
      />
      <div
        className={`absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md overflow-hidden ${level.avatarBgClass}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={getDicebearUrl(user.email || user.name)}
          alt={user.name}
          className="h-full w-full object-cover"
        />
      </div>
      <span
        className={`absolute top-3 left-3 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${level.badgeClass}`}
      >
        {level.badge}
      </span>
      <span
        title={user.isActive ? "ACTIVE" : "SUSPENDED"}
        className={`absolute top-3.5 right-3 h-2 w-2 rounded-full ${
          user.isActive ? "bg-emerald-500" : "bg-rose-400"
        }`}
      />
      <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
      <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
        {user.roleTitle}
      </p>
      <p className="text-[10px] text-slate-400 truncate mt-0.5">{user.email}</p>
    </motion.div>
  );
}

function OrgPersonNode({
  node,
  topBarClass,
  avatarBgClass,
  index = 0,
}: {
  node: OrgTreeUser;
  topBarClass: string;
  avatarBgClass: string;
  index?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = node.children.length > 0;
  const totalReports = countSubtree(node);

  return (
    <div className="flex flex-col items-center">
      {/* Person Card with Overlapping Circular DiceBear Avatar */}
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, delay: Math.min(index * 0.05, 0.25) }}
        whileHover={{
          y: -4,
          boxShadow: "0 16px 32px -12px rgba(15, 23, 42, 0.16)",
        }}
        className="relative mt-6 w-52 rounded-2xl bg-white shadow-[0_4px_20px_-4px_rgba(15,23,42,0.08)] border border-slate-100 overflow-visible pt-8 pb-3.5 px-3 text-center transition-colors"
      >
        {/* Colored Top Accent Strip */}
        <div
          className={`absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl ${topBarClass}`}
        />

        {/* Overlapping Circular Voxel-Art Avatar */}
        <div
          className={`absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md overflow-hidden ${avatarBgClass}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getDicebearUrl(node.email || node.name)}
            alt={node.name}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Top-Left Count / Expand-Collapse Pill */}
        {totalReports > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            title={expanded ? "Collapse team" : "Expand team"}
            className="absolute top-3 left-2.5 inline-flex items-center gap-0.5 rounded-md bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 transition-colors"
          >
            <span>{totalReports}</span>
            {expanded ? (
              <ChevronUp className="h-2.5 w-2.5" />
            ) : (
              <ChevronDown className="h-2.5 w-2.5" />
            )}
          </button>
        )}

        {/* Top-Right Status Dot */}
        <span
          title={node.isActive ? "ACTIVE" : "SUSPENDED"}
          className={`absolute top-3.5 right-3 h-2 w-2 rounded-full ${
            node.isActive ? "bg-emerald-500" : "bg-rose-400"
          }`}
        />

        <p className="text-sm font-bold text-slate-900 truncate">{node.name}</p>
        <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
          {node.roleTitle} · L{node.hierarchyLevel}
        </p>
        <p className="text-[10px] text-slate-400 truncate mt-0.5">
          {node.email}
        </p>
      </motion.div>

      {/* Connector + Children */}
      <AnimatePresence initial={false}>
        {hasChildren && expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="flex flex-col items-center overflow-visible"
          >
            {/* Vertical Stem Down with Level Label */}
            <LevelConnector label={getChildLevelLabel(node.hierarchyLevel)} />

            {/* Children Row with Horizontal Connector Bar */}
            <BranchRow
              items={node.children}
              getKey={(child) => child._id}
              renderItem={(child, idx) => (
                <OrgPersonNode
                  node={child}
                  topBarClass={topBarClass}
                  avatarBgClass={avatarBgClass}
                  index={idx}
                />
              )}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DepartmentTreeRow({
  departments,
  paletteOffset = 0,
}: {
  departments: OrgTreeDepartment[];
  paletteOffset?: number;
}) {
  return (
    <BranchRow
      items={departments}
      getKey={(dept) => dept._id}
      itemClassName="px-5"
      renderItem={(dept, deptIdx) => {
        const palette = DEPT_PALETTES[(deptIdx + paletteOffset) % DEPT_PALETTES.length];
        const deptCount = countDepartmentMembers(dept.heads);
        return (
          <>
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25, delay: deptIdx * 0.06 }}
              whileHover={{ scale: 1.04 }}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm ${palette.pillBg}`}
            >
              <span>{dept.name}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${palette.pillCount}`}
              >
                {deptCount}
              </span>
            </motion.div>

            {dept.heads.length > 0 ? (
              <div className="flex flex-col items-center">
                <LevelConnector label="Level 4 · Department Head" />
                <BranchRow
                  items={dept.heads}
                  getKey={(head) => head._id}
                  renderItem={(head, hIdx) => (
                    <OrgPersonNode
                      node={head}
                      topBarClass={palette.topBar}
                      avatarBgClass={palette.avatarBg}
                      index={hIdx}
                    />
                  )}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="w-[2px] h-5 bg-slate-200" />
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 px-4 py-2.5 text-[11px] text-slate-400">
                  No Dept Head (L4) yet
                </div>
              </div>
            )}
          </>
        );
      }}
    />
  );
}

function CompanyBranch({
  company,
  index,
}: {
  company: OrgTreeCompany;
  index: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasContent =
    Boolean(company.primaryCeo) ||
    company.csuiteUsers.length > 0 ||
    company.departments.length > 0;

  return (
    <div className="flex flex-col items-center">
      {/* Company Card */}
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, delay: index * 0.05 }}
        className={`relative mt-6 w-60 rounded-2xl border px-4 pt-7 pb-3.5 text-center shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] ${
          company.isActive
            ? "bg-white border-blue-200/80"
            : "bg-slate-50/80 border-dashed border-slate-300 opacity-75"
        }`}
      >
        <div className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl bg-blue-600" />
        <div className="absolute -top-5 left-1/2 -translate-x-1/2 h-10 w-10 rounded-full border-2 border-white shadow-md bg-blue-600 text-white flex items-center justify-center">
          <Briefcase className="h-4 w-4" />
        </div>

        {/* Expand / Collapse toggle */}
        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          title={expanded ? "Collapse company" : "Expand company"}
          className="absolute top-3 left-2.5 inline-flex items-center gap-0.5 rounded-md bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 transition-colors"
        >
          <span>{company.employeeCount}</span>
          {expanded ? (
            <ChevronUp className="h-2.5 w-2.5" />
          ) : (
            <ChevronDown className="h-2.5 w-2.5" />
          )}
        </button>

        {/* Active Status Dot */}
        <span
          title={company.isActive ? "ACTIVE" : "INACTIVE"}
          className={`absolute top-3.5 right-3 h-2 w-2 rounded-full ${
            company.isActive ? "bg-emerald-500" : "bg-rose-400"
          }`}
        />

        <p className="text-sm font-bold text-slate-900 truncate">{company.name}</p>
        <div className="flex items-center justify-center gap-1.5 mt-1">
          {company.code && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-mono font-bold text-slate-600">
              {company.code}
            </span>
          )}
          <span className="text-[10px] text-slate-500">
            {company.departments.length}{" "}
            {company.departments.length === 1 ? "dept" : "depts"}
          </span>
        </div>
      </motion.div>

      <AnimatePresence initial={false}>
        {expanded && hasContent && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="flex flex-col items-center overflow-visible rounded-2xl border border-dashed border-slate-200/80 bg-white/40 px-4 pb-5 mt-2"
          >
            {/* Primary CEO (L2) */}
            <LevelConnector label="Level 2 · Primary CEO" />
            {company.primaryCeo ? (
              <ExecCard
                user={company.primaryCeo}
                level={{
                  key: `ceo-${company._id}`,
                  label: "Level 2 · Primary CEO",
                  users: [company.primaryCeo],
                  badge: "L2",
                  badgeClass: "bg-blue-50 text-blue-700",
                  accentClass: "bg-blue-600",
                  avatarBgClass: "bg-blue-50",
                }}
                index={0}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-4 py-2.5 text-[11px] text-slate-400">
                No Primary CEO (L2) assigned
              </div>
            )}

            {/* C-Suite Executives (L3) */}
            {company.csuiteUsers.length > 0 && (
              <>
                <LevelConnector label="Level 3 · C-Suite" />
                <BranchRow
                  items={company.csuiteUsers}
                  getKey={(u) => u._id}
                  itemClassName="px-3"
                  joinBelow={company.departments.length > 0}
                  renderItem={(user, idx) => (
                    <ExecCard
                      user={user}
                      level={{
                        key: `csuite-${company._id}`,
                        label: "Level 3 · C-Suite",
                        users: company.csuiteUsers,
                        badge: "L3",
                        badgeClass: "bg-slate-100 text-slate-700",
                        accentClass: "bg-slate-700",
                        avatarBgClass: "bg-slate-100",
                      }}
                      index={idx}
                    />
                  )}
                />
              </>
            )}

            {/* Company Departments -> L4-L7 */}
            {company.departments.length > 0 && (
              <>
                <LevelConnector label="Departments" />
                <DepartmentTreeRow
                  departments={company.departments}
                  paletteOffset={index}
                />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2;
/** Dot spacing at 100% zoom, in px. */
const GRID_SIZE = 24;
/** Shared by the content transform and the dot grid so they move in lockstep. */
const VIEW_TRANSITION = "150ms cubic-bezier(0.4, 0, 0.2, 1)";

type View = { x: number; y: number; zoom: number };

const clampZoom = (z: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +z.toFixed(2)));

/**
 * Zooms to `nextZoom` keeping the point `p` (in the content layer's
 * untransformed coordinates) fixed on screen.
 */
function zoomAround(
  view: View,
  nextZoom: number,
  p: { x: number; y: number },
): View {
  const zoom = clampZoom(nextZoom);
  const k = zoom / view.zoom;
  return {
    zoom,
    x: p.x - (p.x - view.x) * k,
    y: p.y - (p.y - view.y) * k,
  };
}

function OrgTreeContent() {
  const searchParams = useSearchParams();
  const orgName = (searchParams.get("name") ?? "").trim();
  // One state for pan + zoom so zoom-around-a-point updates both atomically.
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const { x: panX, y: panY, zoom } = view;
  const [isDragging, setIsDragging] = useState(false);
  // Continuous input (wheel/pinch) is applied without easing to avoid lag.
  const [isWheeling, setIsWheeling] = useState(false);
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);
  const [canvasEl, setCanvasEl] = useState<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  /** Converts a client point to the content layer's untransformed coordinates. */
  const toContentPoint = (clientX: number, clientY: number) => {
    const content = contentRef.current;
    if (!canvasEl || !content) return { x: 0, y: 0 };
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: clientX - rect.left - canvasEl.clientLeft - content.offsetLeft,
      y: clientY - rect.top - canvasEl.clientTop - content.offsetTop,
    };
  };

  /** Button zoom: anchor on the visible canvas center. */
  const zoomBy = (delta: number) => {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const center = toContentPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    setView((v) => zoomAround(v, v.zoom + delta, center));
  };

  useEffect(() => {
    if (!canvasEl) return;

    const handleWheel = (e: WheelEvent) => {
      // Zoom only with Cmd (Mac), Ctrl (Windows/Linux), or trackpad pinch (browsers set ctrlKey: true)
      if (!e.ctrlKey && !e.metaKey) return;

      e.preventDefault();
      const content = contentRef.current;
      if (!content) return;
      const rect = canvasEl.getBoundingClientRect();
      const point = {
        x: e.clientX - rect.left - canvasEl.clientLeft - content.offsetLeft,
        y: e.clientY - rect.top - canvasEl.clientTop - content.offsetTop,
      };
      // Multiplicative steps feel even at every zoom level; small deltas come from trackpads.
      const factor =
        Math.abs(e.deltaY) < 40
          ? Math.exp(-e.deltaY * 0.01)
          : e.deltaY > 0
            ? 0.9
            : 1.1;
      setView((v) => zoomAround(v, v.zoom * factor, point));

      setIsWheeling(true);
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = setTimeout(() => setIsWheeling(false), 150);
    };

    canvasEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      canvasEl.removeEventListener("wheel", handleWheel);
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
    };
  }, [canvasEl]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX,
      panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const start = dragStartRef.current;
    setView((v) => ({ ...v, x: start.panX + dx, y: start.panY + dy }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["org-tree-page", orgName],
    enabled: Boolean(orgName),
    queryFn: async () => {
      const qs = new URLSearchParams({
        view: "tree",
        organizationName: orgName,
      });
      const res = await fetch(`/api/v1/org?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load organization tree");
      return (await res.json()) as { data: OrgTreeResponse };
    },
  });

  const tree = data?.data;
  const totalMembers = useMemo(() => {
    if (!tree) return 0;
    const deptSum = tree.departments.reduce(
      (acc, d) => acc + countDepartmentMembers(d.heads),
      0,
    );
    const companySum = (tree.companies ?? []).reduce(
      (acc, c) => acc + c.employeeCount,
      0,
    );
    return (
      tree.directors.length +
      tree.ceos.length +
      tree.csuiteUsers.length +
      companySum +
      deptSum
    );
  }, [tree]);

  // Leadership levels top-down; empty levels are skipped so lines stay continuous.
  const execLevels = useMemo<ExecLevel[]>(() => {
    if (!tree) return [];
    const levels: ExecLevel[] = [
      {
        key: "directors",
        label: "Level 1 · Director",
        users: tree.directors,
        badge: "L1",
        badgeClass: "bg-slate-900 text-white",
        accentClass: "bg-slate-900",
        avatarBgClass: "bg-slate-100",
      },
      {
        key: "ceos",
        label: "Level 2 · CEO",
        users: tree.ceos,
        badge: "L2",
        badgeClass: "bg-blue-50 text-blue-700",
        accentClass: "bg-blue-600",
        avatarBgClass: "bg-blue-50",
      },
      {
        key: "csuite",
        label: "Level 3 · C-Suite",
        users: tree.csuiteUsers,
        badge: "L3",
        badgeClass: "bg-slate-100 text-slate-700",
        accentClass: "bg-slate-700",
        avatarBgClass: "bg-slate-100",
      },
    ];
    return levels.filter((l) => l.users.length > 0);
  }, [tree]);

  // Animate only discrete changes (buttons/reset); follow drags and wheel 1:1.
  const animate = !isDragging && !isWheeling;
  // Dots shrink a little when zoomed out and grow a little when zoomed in.
  const dotRadius = +(1.2 * Math.min(1.4, Math.max(0.75, zoom))).toFixed(2);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <Link href="/dashboard/org">
            <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-[#2874f0]" />
              {orgName || "Organization Chart"}
            </h1>
            <p className="text-xs text-slate-500">
              Visual reporting diagram across Organization, Departments, and
              Teams.
            </p>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1 self-start">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => zoomBy(-0.1)}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs font-semibold text-slate-700 w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => zoomBy(0.1)}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setView({ x: 0, y: 0, zoom: 1 })}
            aria-label="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </motion.div>

      {!orgName ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No organization selected. Go back to{" "}
          <Link href="/dashboard/org" className="text-blue-600 underline">
            Organization Structure
          </Link>
          .
        </div>
      ) : isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          Loading organization chart...
        </div>
      ) : error || !tree ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-700">
          Unable to load organization chart.
        </div>
      ) : (
        <div
          ref={setCanvasEl}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            // The grid shares the content's transform: spacing scales with zoom and
            // a dot sits on the content origin (pan). The content layer starts at
            // the canvas's top-left (padding lives inside it), so dots stay locked
            // to the cards at every zoom level.
            backgroundImage: `radial-gradient(circle, #cbd5e1 ${dotRadius}px, transparent ${dotRadius}px)`,
            backgroundSize: `${GRID_SIZE * zoom}px ${GRID_SIZE * zoom}px`,
            backgroundPosition: `${panX - (GRID_SIZE * zoom) / 2}px ${panY - (GRID_SIZE * zoom) / 2}px`,
            transition: animate
              ? `background-size ${VIEW_TRANSITION}, background-position ${VIEW_TRANSITION}`
              : "none",
          }}
          className={`relative rounded-2xl border border-slate-200/80 bg-[#f8fafc] h-[calc(100vh-150px)] min-h-[720px] overflow-hidden select-none ${
            isDragging ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          <div className="pointer-events-none fixed sm:absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-slate-500 shadow-2xs backdrop-blur-xs">
            <span>
              <strong className="font-semibold text-slate-700">Drag</strong> to
              pan
            </span>
            <span className="text-slate-300">·</span>
            <span>
              <strong className="font-semibold text-slate-700">
                Cmd/Ctrl + Scroll
              </strong>{" "}
              or <strong className="font-semibold text-slate-700">Pinch</strong>{" "}
              to zoom
            </span>
          </div>
          <div
            ref={contentRef}
            style={{
              transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
              transformOrigin: "0 0",
              transition: animate ? `transform ${VIEW_TRANSITION}` : "none",
            }}
            className="inline-flex min-w-full flex-col items-center p-8 sm:p-10 will-change-transform"
          >
            {/* Organization Root */}
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.3 }}
              className="relative mt-6 w-60 rounded-2xl bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] border border-slate-100 pt-8 pb-4 px-4 text-center"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl bg-slate-800" />
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md bg-slate-900 text-white flex items-center justify-center">
                <Building2 className="h-5 w-5" />
              </div>
              <p className="text-sm font-bold text-slate-900 truncate">
                {tree.organizationName}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Organization · {totalMembers}{" "}
                {totalMembers === 1 ? "member" : "members"}
              </p>
            </motion.div>

            {/* Leadership: L1 Director -> L2 CEO -> L3 C-Suite */}
            {execLevels.map((level, levelIdx) => {
              const hasMoreBelow =
                levelIdx < execLevels.length - 1 ||
                (tree.companies?.length ?? 0) > 0 ||
                tree.departments.length > 0;
              return (
                <div key={level.key} className="flex flex-col items-center">
                  <LevelConnector label={level.label} />
                  <BranchRow
                    items={level.users}
                    getKey={(u) => u._id}
                    itemClassName="px-4"
                    joinBelow={hasMoreBelow}
                    renderItem={(user, idx) => (
                      <ExecCard user={user} level={level} index={idx} />
                    )}
                  />
                </div>
              );
            })}

            {/* Companies (Optional Multi-Company Branches) */}
            {(tree.companies?.length ?? 0) > 0 && (
              <>
                <LevelConnector label="Companies" />
                <BranchRow
                  items={tree.companies!}
                  getKey={(c) => c._id}
                  itemClassName="px-6"
                  renderItem={(company, cIdx) => (
                    <CompanyBranch company={company} index={cIdx} />
                  )}
                />
              </>
            )}

            {/* Direct / Organization-level Departments */}
            {tree.departments.length > 0 && (
              <>
                <LevelConnector
                  label={
                    (tree.companies?.length ?? 0) > 0
                      ? "Direct Departments"
                      : "Departments"
                  }
                />
                <DepartmentTreeRow departments={tree.departments} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrgTreeViewPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">
          Loading organization chart...
        </div>
      }
    >
      <OrgTreeContent />
    </Suspense>
  );
}
