"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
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
  isActive: boolean;
  children: OrgTreeUser[];
}

interface OrgTreeResponse {
  organizationName: string;
  directors: OrgTreeUser[];
  ceos: OrgTreeUser[];
  csuiteUsers: OrgTreeUser[];
  departments: {
    _id: string;
    name: string;
    heads: OrgTreeUser[];
  }[];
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
            <div className="relative flex items-start justify-center gap-6">
              {node.children.map((child, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === node.children.length - 1;
                const isOnly = node.children.length === 1;
                return (
                  <div
                    key={child._id}
                    className="relative flex flex-col items-center"
                  >
                    {!isOnly && (
                      <div
                        className={`absolute top-0 h-[2px] bg-slate-200 ${
                          isFirst
                            ? "left-1/2 right-0"
                            : isLast
                              ? "left-0 right-1/2"
                              : "left-0 right-0"
                        }`}
                      />
                    )}
                    <div className="w-[2px] h-5 bg-slate-200" />
                    <OrgPersonNode
                      node={child}
                      topBarClass={topBarClass}
                      avatarBgClass={avatarBgClass}
                      index={idx}
                    />
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function OrgTreeContent() {
  const searchParams = useSearchParams();
  const orgName = (searchParams.get("name") ?? "").trim();
  const [zoom, setZoom] = useState(1);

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
      0
    );
    return tree.csuiteUsers.length + deptSum;
  }, [tree]);

  const primaryRoot = tree?.csuiteUsers[0] ?? null;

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
            onClick={() => setZoom((z) => Math.max(0.65, +(z - 0.1).toFixed(2)))}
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
            onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(2)))}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setZoom(1)}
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
        <div className="rounded-2xl border border-slate-200/80 bg-[#f8fafc] min-h-[70vh] overflow-x-auto p-8 sm:p-10">
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "top center",
            }}
            className="inline-flex min-w-full flex-col items-center transition-transform duration-200"
          >
            {/* Level 1: Director */}
            {tree.directors.length > 0 && (
              <>
                <span className="mb-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 shadow-2xs">
                  Level 1 · Director
                </span>
                <div className="flex flex-wrap items-start justify-center gap-6">
                  {tree.directors.map((dir, idx) => (
                    <motion.div
                      key={dir._id}
                      initial={{ opacity: 0, y: -12, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.28, delay: idx * 0.05 }}
                      whileHover={{
                        y: -4,
                        boxShadow: "0 18px 34px -12px rgba(15, 23, 42, 0.16)",
                      }}
                      className="relative mt-6 w-56 rounded-2xl bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] border border-slate-100 pt-8 pb-4 px-4 text-center"
                    >
                      <div className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl bg-slate-900" />
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md overflow-hidden bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getDicebearUrl(dir.email || dir.name)}
                          alt={dir.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span className="absolute top-3 left-3 rounded-md bg-slate-900 text-white px-1.5 py-0.5 text-[10px] font-bold">
                        L1
                      </span>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {dir.name}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                        {dir.roleTitle}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">
                        {dir.email}
                      </p>
                    </motion.div>
                  ))}
                </div>
                <LevelConnector label="Level 2 · CEO" />
              </>
            )}

            {/* Level 2: CEO */}
            {tree.ceos.length > 0 && (
              <>
                <div className="flex flex-wrap items-start justify-center gap-6">
                  {tree.ceos.map((ceo, idx) => (
                    <motion.div
                      key={ceo._id}
                      initial={{ opacity: 0, y: -12, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.28, delay: 0.05 + idx * 0.05 }}
                      whileHover={{
                        y: -4,
                        boxShadow: "0 18px 34px -12px rgba(15, 23, 42, 0.16)",
                      }}
                      className="relative mt-6 w-56 rounded-2xl bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] border border-slate-100 pt-8 pb-4 px-4 text-center"
                    >
                      <div className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl bg-blue-600" />
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md overflow-hidden bg-blue-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getDicebearUrl(ceo.email || ceo.name)}
                          alt={ceo.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span className="absolute top-3 left-3 rounded-md bg-blue-50 text-blue-700 px-1.5 py-0.5 text-[10px] font-bold">
                        L2
                      </span>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {ceo.name}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                        {ceo.roleTitle}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">
                        {ceo.email}
                      </p>
                    </motion.div>
                  ))}
                </div>
                <LevelConnector
                  label={primaryRoot ? "Level 3 · C-Suite" : "Organization"}
                />
              </>
            )}

            {/* Level 3: C-Suite Executive (or Organization Root Card) */}
            {primaryRoot ? (
              <div className="flex flex-col items-center">
                <div className="flex flex-wrap items-start justify-center gap-6">
                  {tree.csuiteUsers.map((exec, idx) => (
                    <motion.div
                      key={exec._id}
                      initial={{ opacity: 0, y: -12, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.3, delay: idx * 0.05 }}
                      whileHover={{
                        y: -4,
                        boxShadow: "0 18px 34px -12px rgba(15, 23, 42, 0.16)",
                      }}
                      className="relative mt-6 w-56 rounded-2xl bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.09)] border border-slate-100 pt-8 pb-4 px-4 text-center"
                    >
                      <div className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl bg-slate-700" />
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 h-12 w-12 rounded-full border-2 border-white shadow-md overflow-hidden bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getDicebearUrl(exec.email || exec.name)}
                          alt={exec.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span className="absolute top-3 left-3 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {totalMembers}
                      </span>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {exec.name}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                        {exec.roleTitle} · {tree.organizationName}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">
                        {exec.email}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </div>
            ) : (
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
                <span className="absolute top-3 left-3 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                  {totalMembers}
                </span>
                <p className="text-sm font-bold text-slate-900 truncate">
                  {tree.organizationName}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Organization Root
                </p>
              </motion.div>
            )}

            {/* Vertical Stem from Root to Departments */}
            {tree.departments.length > 0 && (
              <>
                <LevelConnector label="Departments" />

                {/* Departments Row */}
                <div className="relative flex items-start justify-center gap-10">
                  {tree.departments.map((dept, deptIdx) => {
                    const palette =
                      DEPT_PALETTES[deptIdx % DEPT_PALETTES.length];
                    const deptCount = countDepartmentMembers(dept.heads);
                    const isFirst = deptIdx === 0;
                    const isLast = deptIdx === tree.departments.length - 1;
                    const isOnly = tree.departments.length === 1;

                    return (
                      <div
                        key={dept._id}
                        className="relative flex flex-col items-center"
                      >
                        {/* Horizontal Branch Connector */}
                        {!isOnly && (
                          <div
                            className={`absolute top-0 h-[2px] bg-slate-200 ${
                              isFirst
                                ? "left-1/2 right-0"
                                : isLast
                                  ? "left-0 right-1/2"
                                  : "left-0 right-0"
                            }`}
                          />
                        )}
                        <div className="w-[2px] h-6 bg-slate-200" />

                        {/* Colored Department Pill */}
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

                        {/* Department Heads (L4) -> Managers (L5) -> Team Leads (L6) -> Staff (L7) */}
                        {dept.heads.length > 0 ? (
                          <div className="flex flex-col items-center">
                            <LevelConnector label="Level 4 · Department Head" />
                            <div className="relative flex items-start justify-center gap-6">
                              {dept.heads.map((head, hIdx) => {
                                const hFirst = hIdx === 0;
                                const hLast = hIdx === dept.heads.length - 1;
                                const hOnly = dept.heads.length === 1;
                                return (
                                  <div
                                    key={head._id}
                                    className="relative flex flex-col items-center"
                                  >
                                    {!hOnly && (
                                      <div
                                        className={`absolute top-0 h-[2px] bg-slate-200 ${
                                          hFirst
                                            ? "left-1/2 right-0"
                                            : hLast
                                              ? "left-0 right-1/2"
                                              : "left-0 right-0"
                                        }`}
                                      />
                                    )}
                                    {!hOnly && (
                                      <div className="w-[2px] h-4 bg-slate-200" />
                                    )}
                                    <OrgPersonNode
                                      node={head}
                                      topBarClass={palette.topBar}
                                      avatarBgClass={palette.avatarBg}
                                      index={hIdx}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center">
                            <div className="w-[2px] h-5 bg-slate-200" />
                            <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 px-4 py-2.5 text-[11px] text-slate-400">
                              No Dept Head (L4) yet
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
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
