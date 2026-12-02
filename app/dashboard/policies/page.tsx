"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface PolicyItem {
  _id: string;
  name: string;
  roleCode: string;
  resourceType: string;
  actions: string[];
  scope: string;
  effect: "ALLOW" | "DENY";
  maskedFields?: string[];
}

interface UserOption {
  _id: string;
  name: string;
  email: string;
  roleCode: string;
  department: string;
}

interface DelegationItem {
  _id: string;
  delegateId: string;
  roleCode: string;
  validFrom: string;
  validTo: string;
  reason: string;
}

interface RoleItem {
  _id: string;
  code: string;
  title: string;
  department: string;
  hierarchyLevel: number;
}

const RESOURCES = ["User", "Lead", "SalesOrder", "Invoice", "Expense", "Payroll", "AuditEvent"];
const ACTIONS = ["read", "list", "create", "update", "delete", "export", "approve", "refund", "pay"];

export default function PoliciesAndSimulatorPage() {
  const queryClient = useQueryClient();

  // Policy creation state
  const [policyName, setPolicyName] = useState("");
  const [roleCode, setRoleCode] = useState("BDE");
  const [resourceType, setResourceType] = useState("Lead");
  const [policyAction, setPolicyAction] = useState("export");
  const [effect, setEffect] = useState<"ALLOW" | "DENY">("DENY");

  // Delegation state
  const [delegateId, setDelegateId] = useState("");
  const [delegateRole, setDelegateRole] = useState("ACTING_MANAGER");
  const [validFrom, setValidFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [validTo, setValidTo] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );

  // Custom role state
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleTitle, setNewRoleTitle] = useState("");
  const [newRoleDept, setNewRoleDept] = useState("SALES");

  // Simulator state
  const [simUserId, setSimUserId] = useState("");
  const [simResource, setSimResource] = useState("Expense");
  const [simAction, setSimAction] = useState("approve");
  const [createdBySelf, setCreatedBySelf] = useState(true);
  const [simResult, setSimResult] = useState<{
    decision: "ALLOW" | "DENY";
    reason: string;
    maskedFields: string[];
    trace: string[];
  } | null>(null);

  const { data: policyData } = useQuery({
    queryKey: ["admin-policies"],
    queryFn: async () => {
      const res = await fetch("/api/v1/admin/policies");
      if (!res.ok) throw new Error("Failed to load policies");
      return (await res.json()) as {
        data: {
          policies: PolicyItem[];
          roles: RoleItem[];
          delegations: DelegationItem[];
        };
      };
    },
  });

  const { data: usersData } = useQuery({
    queryKey: ["sim-users"],
    queryFn: async () => {
      const res = await fetch("/api/v1/users?limit=50");
      if (!res.ok) throw new Error("Failed to load users");
      return (await res.json()) as { data: UserOption[] };
    },
  });

  const users = usersData?.data ?? [];
  const policies = policyData?.data?.policies ?? [];
  const roles = policyData?.data?.roles ?? [];
  const delegations = policyData?.data?.delegations ?? [];

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "role",
        roleCode: newRoleCode,
        title: newRoleTitle,
        department: newRoleDept,
        hierarchyLevel: 6,
      }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create role");
      return;
    }
    toast.success(`Created custom role: ${newRoleTitle}`);
    setNewRoleCode("");
    setNewRoleTitle("");
    await queryClient.invalidateQueries({ queryKey: ["admin-policies"] });
  };

  const handleCreateDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = delegateId || users[0]?._id;
    if (!targetId) {
      toast.error("Select a delegate user");
      return;
    }
    const res = await fetch("/api/v1/admin/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "delegation",
        delegateId: targetId,
        roleCode: delegateRole,
        validFrom,
        validTo,
        reason: "Temporary acting authority",
      }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to grant delegation");
      return;
    }
    toast.success("Temporary delegation granted");
    await queryClient.invalidateQueries({ queryKey: ["admin-policies"] });
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "policy",
        name: policyName || `${roleCode} ${effect} ${policyAction} ${resourceType}`,
        roleCode,
        resourceType,
        actions: [policyAction],
        scope: "department",
        effect,
      }),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create policy");
      return;
    }

    toast.success("Policy rule saved");
    setPolicyName("");
    await queryClient.invalidateQueries({ queryKey: ["admin-policies"] });
  };

  const handleSimulate = async () => {
    const targetId = simUserId || users[0]?._id;
    if (!targetId) {
      toast.error("No user available to simulate");
      return;
    }

    const res = await fetch("/api/v1/admin/policies/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: targetId,
        resourceType: simResource,
        action: simAction,
        createdBySelf,
      }),
    });

    const payload = (await res.json()) as {
      data?: {
        decision: "ALLOW" | "DENY";
        reason: string;
        maskedFields: string[];
        trace: string[];
      };
      error?: string;
    };

    if (!res.ok || !payload.data) {
      toast.error(payload.error ?? "Simulation failed");
      return;
    }

    setSimResult(payload.data);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#2874f0]" />
          Policy Engine &amp; Permission Simulator
        </h1>
        <p className="text-sm text-slate-500">
          Configure RBAC/ABAC rules and simulate ALLOW/DENY decisions with
          Maker-Checker verification.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Permission Simulator */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Permission Simulator
          </h2>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Target User</Label>
              <Select
                value={simUserId || users[0]?._id || ""}
                onValueChange={(v) => v && setSimUserId(v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select user" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u._id} value={u._id}>
                      {u.name} ({u.roleCode} &middot; {u.department})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Resource</Label>
                <Select
                  value={simResource}
                  onValueChange={(v) => v && setSimResource(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RESOURCES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Action</Label>
                <Select
                  value={simAction}
                  onValueChange={(v) => v && setSimAction(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTIONS.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="maker-checker-self"
                checked={createdBySelf}
                onCheckedChange={(c) => setCreatedBySelf(c === true)}
              />
              <Label
                htmlFor="maker-checker-self"
                className="text-xs font-medium text-slate-600 cursor-pointer"
              >
                Simulate record created by same user (Maker-Checker test)
              </Label>
            </div>

            <Button
              type="button"
              onClick={handleSimulate}
              className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              Run Simulation
            </Button>
          </div>

          {simResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Decision
                </span>
                <Badge
                  className={
                    simResult.decision === "ALLOW"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-red-50 text-red-700 border-red-200"
                  }
                  variant="outline"
                >
                  {simResult.decision}
                </Badge>
              </div>
              <ul className="space-y-1 text-xs text-slate-600 font-mono">
                {simResult.trace.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Create Policy Rule */}
        <form
          onSubmit={handleCreatePolicy}
          className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Add Custom Policy Rule
          </h2>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Rule Name</Label>
            <Input
              value={policyName}
              onChange={(e) => setPolicyName(e.target.value)}
              placeholder="e.g. Block BDE Lead Export"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Role Code</Label>
              <Input
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Effect</Label>
              <Select
                value={effect}
                onValueChange={(v) => v && setEffect(v as "ALLOW" | "DENY")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALLOW">ALLOW</SelectItem>
                  <SelectItem value="DENY">DENY</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Resource</Label>
              <Select
                value={resourceType}
                onValueChange={(v) => v && setResourceType(v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESOURCES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Action</Label>
              <Select
                value={policyAction}
                onValueChange={(v) => v && setPolicyAction(v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIONS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button
            type="submit"
            className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Save Policy
          </Button>
        </form>
      </div>

      {/* Active Policies List */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Configured Policy Rules ({policies.length})
        </h2>
        {policies.length === 0 ? (
          <p className="text-xs text-slate-500">
            No custom policies created yet. Default hierarchy &amp; Maker-Checker
            rules are active.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {policies.map((p) => (
              <div
                key={p._id}
                className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {p.name}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {p.roleCode} &rarr; {p.actions.join(", ")} on{" "}
                    {p.resourceType} ({p.scope})
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    p.effect === "ALLOW"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-red-50 text-red-700"
                  }
                >
                  {p.effect}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Temporary Delegations */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">
          Temporary Acting Delegations ({delegations.length})
        </h2>
        <form
          onSubmit={handleCreateDelegation}
          className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end"
        >
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Delegate To</Label>
            <Select
              value={delegateId || users[0]?._id || ""}
              onValueChange={(v) => v && setDelegateId(v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select user" />
              </SelectTrigger>
              <SelectContent>
                {users.map((u) => (
                  <SelectItem key={u._id} value={u._id}>
                    {u.name} ({u.roleCode})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Acting Role</Label>
            <Input
              value={delegateRole}
              onChange={(e) => setDelegateRole(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Valid From</Label>
            <Input
              type="date"
              value={validFrom}
              onChange={(e) => setValidFrom(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Valid To</Label>
            <Input
              type="date"
              value={validTo}
              onChange={(e) => setValidTo(e.target.value)}
              required
            />
          </div>
          <Button
            type="submit"
            className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
          >
            Grant Delegation
          </Button>
        </form>

        {delegations.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {delegations.map((d) => (
              <div
                key={d._id}
                className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{d.roleCode}</p>
                  <p className="font-mono text-slate-500">
                    {new Date(d.validFrom).toLocaleDateString()} &rarr;{" "}
                    {new Date(d.validTo).toLocaleDateString()}
                  </p>
                </div>
                <Badge variant="outline" className="bg-blue-50 text-[#2874f0]">
                  ACTIVE
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Custom Roles */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">
          Custom Roles ({roles.length})
        </h2>
        <form
          onSubmit={handleCreateRole}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
        >
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Role Code</Label>
            <Input
              value={newRoleCode}
              onChange={(e) => setNewRoleCode(e.target.value)}
              placeholder="e.g. REGIONAL_LEAD"
              required
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Role Title</Label>
            <Input
              value={newRoleTitle}
              onChange={(e) => setNewRoleTitle(e.target.value)}
              placeholder="e.g. Regional Sales Lead"
              required
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Department</Label>
            <Select
              value={newRoleDept}
              onValueChange={(v) => v && setNewRoleDept(v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["SALES", "MARKETING", "ENGINEERING", "OPERATIONS", "FINANCE", "HR_ADMIN"].map(
                  (d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="submit"
            className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
          >
            Create Custom Role
          </Button>
        </form>

        {roles.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {roles.map((r) => (
              <div
                key={r._id}
                className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{r.title}</p>
                  <p className="font-mono text-slate-500">
                    {r.code} &middot; {r.department}
                  </p>
                </div>
                <Badge variant="outline">L{r.hierarchyLevel}</Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
