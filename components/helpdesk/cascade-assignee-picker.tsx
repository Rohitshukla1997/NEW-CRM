"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { Label } from "@/components/ui/label";

export type CascadeAgent = {
  _id: string;
  name: string;
  email?: string;
  department: string;
  hierarchyLevel: number;
  roleTitle?: string;
  managerId?: string | null;
};

const LEVEL_NAMES: Record<number, string> = {
  1: "1. Select Director (Level 1)",
  2: "2. Select CEO (Level 2)",
  3: "3. Select C-Suite (Level 3)",
  4: "4. Select Department Head (Level 4)",
  5: "5. Select Manager (Level 5)",
  6: "6. Select Team Lead (Level 6)",
  7: "7. Select Staff (Level 7)",
};

interface CascadeAssigneePickerProps {
  actorLevel: number;
  agents: CascadeAgent[];
  value: string;
  disabled?: boolean;
  onChange: (userId: string, userName: string) => void;
}

export function CascadeAssigneePicker({
  actorLevel,
  agents,
  value,
  disabled = false,
  onChange,
}: CascadeAssigneePickerProps) {
  const startLevel = Math.min(7, Math.max(1, actorLevel + 1));
  const [selectedByLevel, setSelectedByLevel] = useState<Record<number, string>>({});
  const [searchByLevel, setSearchByLevel] = useState<Record<number, string>>({});

  const noopFetchNext = useCallback(() => {}, []);

  useEffect(() => {
    if (!value) {
      setSelectedByLevel({});
      return;
    }
    const agentMap = new Map(agents.map((a) => [String(a._id), a]));
    const chain: Record<number, string> = {};
    let cur = agentMap.get(String(value));
    const visited = new Set<string>();
    while (cur && !visited.has(String(cur._id))) {
      visited.add(String(cur._id));
      if (cur.hierarchyLevel > actorLevel && cur.hierarchyLevel <= 7) {
        chain[cur.hierarchyLevel] = String(cur._id);
      }
      cur = cur.managerId ? agentMap.get(String(cur.managerId)) : undefined;
    }
    setSelectedByLevel(chain);
  }, [value, agents, actorLevel]);

  const levelsToRender = useMemo(() => {
    if (disabled || actorLevel >= 7) return [];
    const list: number[] = [];
    for (let lvl = startLevel; lvl <= 7; lvl++) {
      if (lvl === startLevel) {
        list.push(lvl);
      } else {
        const prevSelected = selectedByLevel[lvl - 1];
        if (!prevSelected) break;
        const children = agents.filter(
          (a) => a.hierarchyLevel === lvl && String(a.managerId || "") === prevSelected
        );
        if (children.length === 0) break;
        list.push(lvl);
      }
    }
    return list;
  }, [actorLevel, startLevel, selectedByLevel, agents, disabled]);

  const handleSelect = (lvl: number, userId: string) => {
    const next: Record<number, string> = {};
    for (let l = startLevel; l < lvl; l++) {
      if (selectedByLevel[l]) next[l] = selectedByLevel[l];
    }
    if (userId) next[lvl] = userId;
    setSelectedByLevel(next);

    let finalId = "";
    for (let l = lvl; l >= startLevel; l--) {
      if (next[l]) {
        finalId = next[l];
        break;
      }
    }
    const found = agents.find((a) => String(a._id) === finalId);
    onChange(finalId, found ? found.name : "Unassigned");
  };

  if (disabled || actorLevel >= 7) {
    const current = agents.find((a) => String(a._id) === value);
    return (
      <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded px-2.5 py-2">
        {current ? `${current.name} (L${current.hierarchyLevel})` : "Assignment restricted for L7/L8"}
      </div>
    );
  }

  const deepestAgent = agents.find((a) => String(a._id) === value);

  return (
    <div className="space-y-3">
      {levelsToRender.map((lvl) => {
        const parentId = lvl === startLevel ? null : selectedByLevel[lvl - 1];
        const query = (searchByLevel[lvl] || "").toLowerCase();
        const rawOptions = agents.filter((a) =>
          lvl === startLevel
            ? a.hierarchyLevel === lvl
            : a.hierarchyLevel === lvl && String(a.managerId || "") === parentId
        );
        const filtered = rawOptions.filter(
          (a) =>
            !query ||
            a.name.toLowerCase().includes(query) ||
            (a.email || "").toLowerCase().includes(query) ||
            a.department.toLowerCase().includes(query)
        );
        const selectedVal = selectedByLevel[lvl] || "";
        const selectedObj = rawOptions.find((a) => String(a._id) === selectedVal);

        return (
          <div key={lvl} className="space-y-1">
            <Label className="text-xs">{LEVEL_NAMES[lvl]}</Label>
            <InfiniteScrollSelect
              value={selectedVal}
              onChange={(v) => handleSelect(lvl, v)}
              placeholder={`Select Level ${lvl} User`}
              onSearchChange={(q) => setSearchByLevel((prev) => (prev[lvl] === q ? prev : { ...prev, [lvl]: q }))}
              fetchNextPage={noopFetchNext}
              options={[
                { value: "", label: lvl === startLevel ? "Unassigned" : `Keep assigned to Level ${lvl - 1}` },
                ...filtered.map((a) => ({
                  value: String(a._id),
                  label: `${a.name}${a.roleTitle ? ` (${a.roleTitle})` : ""}`,
                })),
              ]}
              selectedLabel={
                selectedObj
                  ? `${selectedObj.name}${selectedObj.roleTitle ? ` (${selectedObj.roleTitle})` : ""}`
                  : undefined
              }
            />
          </div>
        );
      })}
      {deepestAgent && (
        <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
          Assigned User: <strong>{deepestAgent.name}</strong> (L{deepestAgent.hierarchyLevel}{deepestAgent.roleTitle ? ` · ${deepestAgent.roleTitle}` : ""})
        </div>
      )}
    </div>
  );
}
