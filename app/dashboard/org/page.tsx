"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebounce } from "@/hooks/use-debounce";
import { useSessionUser } from "@/components/providers/session-user-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface CompanySummary {
  _id: string;
  name: string;
  code: string;
  isActive: boolean;
  primaryCeo: { _id: string; name: string; email: string; isActive: boolean } | null;
  employeeCount: number;
  departments: { _id: string; name: string }[];
}

interface OrgGroup {
  organizationName: string;
  departments: { _id: string; name: string }[];
  companies: CompanySummary[];
}

interface OrgMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function OrgStructurePage() {
  const queryClient = useQueryClient();
  const me = useSessionUser();
  const canManageCompanies = (me?.hierarchyLevel ?? 99) <= 1;

  // Pagination & search state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(9);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [deptInputs, setDeptInputs] = useState<string[]>([""]);

  // Edit modal state
  const [editingGroup, setEditingGroup] = useState<OrgGroup | null>(null);
  const [editOrgName, setEditOrgName] = useState("");
  const [editDepts, setEditDepts] = useState<{ _id?: string; name: string }[]>([]);

  // Quick Add Department modal state
  const [addingToOrg, setAddingToOrg] = useState<string | null>(null);
  const [quickDeptCompanyId, setQuickDeptCompanyId] = useState<string>("");
  const [quickDeptName, setQuickDeptName] = useState("");

  // Create / Edit Company modal state
  const [companyModalOrg, setCompanyModalOrg] = useState<string | null>(null);
  const [editingCompany, setEditingCompany] = useState<CompanySummary | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [companyCode, setCompanyCode] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["org-units", { page, limit, search: debouncedSearch }],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        search: debouncedSearch,
      });
      const res = await fetch(`/api/v1/org?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load org structure");
      return (await res.json()) as { data: OrgGroup[]; meta: OrgMeta };
    },
  });

  const groups = data?.data ?? [];
  const meta = data?.meta ?? { page: 1, limit, total: 0, totalPages: 1 };

  const invalidateOrg = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["org-units"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-setup-org-units"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-setup"] }),
      queryClient.invalidateQueries({ queryKey: ["companies"] }),
      queryClient.invalidateQueries({ queryKey: ["org-tree-page"] }),
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedDepts = deptInputs.map((d) => d.trim()).filter(Boolean);
    if (cleanedDepts.length === 0) {
      toast.error("Please add at least one department");
      return;
    }

    const res = await fetch("/api/v1/org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationName: orgName.trim(),
        departments: cleanedDepts,
      }),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create organization");
      return;
    }

    toast.success(
      `Created "${orgName.trim()}" with ${cleanedDepts.length} department(s)`
    );
    setIsCreateOpen(false);
    setOrgName("");
    setDeptInputs([""]);
    await invalidateOrg();
  };

  const openEditModal = (group: OrgGroup) => {
    setEditingGroup(group);
    setEditOrgName(group.organizationName);
    setEditDepts(group.departments.map((d) => ({ _id: d._id, name: d.name })));
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;

    const validDepts = editDepts
      .map((d) => ({ _id: d._id, name: d.name.trim() }))
      .filter((d) => d.name.length > 0);
    if (validDepts.length === 0) {
      toast.error("At least one department is required");
      return;
    }

    const res = await fetch("/api/v1/org", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        oldOrganizationName: editingGroup.organizationName,
        organizationName: editOrgName.trim(),
        departments: validDepts,
      }),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to update organization");
      return;
    }

    toast.success(`Updated "${editOrgName.trim()}"`);
    setEditingGroup(null);
    await invalidateOrg();
  };

  const handleDeleteOrg = async (organizationName: string) => {
    const res = await fetch(
      `/api/v1/org?organizationName=${encodeURIComponent(organizationName)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Failed to delete organization");
      return;
    }
    toast.success(`Deleted "${organizationName}"`);
    await invalidateOrg();
  };

  const handleDeleteDept = async (id: string, deptName: string) => {
    const res = await fetch(`/api/v1/org?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete department");
      return;
    }
    toast.success(`Removed "${deptName}"`);
    await invalidateOrg();
  };

  const handleQuickAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingToOrg || !quickDeptName.trim()) return;

    const res = await fetch("/api/v1/org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationName: addingToOrg,
        companyId: quickDeptCompanyId || null,
        departments: [quickDeptName.trim()],
      }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to add department");
      return;
    }
    toast.success(`Added "${quickDeptName.trim()}" to ${addingToOrg}`);
    setAddingToOrg(null);
    setQuickDeptCompanyId("");
    setQuickDeptName("");
    await invalidateOrg();
  };

  const openCreateCompanyModal = (organizationName: string) => {
    setEditingCompany(null);
    setCompanyModalOrg(organizationName);
    setCompanyName("");
    setCompanyCode("");
  };

  const openEditCompanyModal = (organizationName: string, company: CompanySummary) => {
    setCompanyModalOrg(organizationName);
    setEditingCompany(company);
    setCompanyName(company.name);
    setCompanyCode(company.code ?? "");
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyModalOrg || !companyName.trim()) return;

    const isEdit = Boolean(editingCompany);
    const res = await fetch("/api/v1/companies", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        isEdit
          ? {
              id: editingCompany!._id,
              name: companyName.trim(),
              code: companyCode.trim().toUpperCase(),
            }
          : {
              organizationName: companyModalOrg,
              name: companyName.trim(),
              code: companyCode.trim().toUpperCase(),
            }
      ),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to save company");
      return;
    }

    toast.success(
      isEdit
        ? `Updated company "${companyName.trim()}"`
        : `Created company "${companyName.trim()}" under ${companyModalOrg}`
    );
    setCompanyModalOrg(null);
    setEditingCompany(null);
    setCompanyName("");
    setCompanyCode("");
    await invalidateOrg();
  };

  const handleToggleCompany = async (company: CompanySummary) => {
    const res = await fetch("/api/v1/companies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: company._id, isActive: !company.isActive }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to update company status");
      return;
    }
    toast.success(`${company.name} is now ${!company.isActive ? "Active" : "Inactive"}`);
    await invalidateOrg();
  };

  const handleDeleteCompany = async (company: CompanySummary) => {
    const res = await fetch(`/api/v1/companies?id=${encodeURIComponent(company._id)}`, {
      method: "DELETE",
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to delete company");
      return;
    }
    toast.success(`Deleted company "${company.name}"`);
    await invalidateOrg();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#2874f0]" />
            Organization Structure
          </h1>
          <p className="text-sm text-slate-500">
            Create Organizations and manage multiple Departments inside each
            Organization.
          </p>
        </div>

        {/* Create Organization Modal */}
        <Dialog
          open={isCreateOpen}
          onOpenChange={(open) => {
            setIsCreateOpen(open);
            if (!open) {
              setOrgName("");
              setDeptInputs([""]);
            }
          }}
        >
          <DialogTrigger
            render={
              <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg self-start" />
            }
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Create Organization
          </DialogTrigger>
          <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-slate-900">
                Create Organization Unit
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Enter an Organization Name and add one or more Departments inside
                it.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4 pt-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Organization Name</Label>
                <Input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. IT Engineer"
                  required
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Departments</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs px-2"
                    onClick={() => setDeptInputs((prev) => [...prev, ""])}
                  >
                    <Plus className="mr-1 h-3 w-3" />
                    Add Department
                  </Button>
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {deptInputs.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        value={val}
                        onChange={(e) => {
                          const next = [...deptInputs];
                          next[idx] = e.target.value;
                          setDeptInputs(next);
                        }}
                        placeholder={
                          idx === 0
                            ? "e.g. IT Support"
                            : idx === 1
                              ? "e.g. Developer"
                              : "e.g. AI Engineer"
                        }
                        required
                      />
                      {deptInputs.length > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 shrink-0 text-slate-500 hover:text-red-600"
                          onClick={() =>
                            setDeptInputs((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                >
                  Save Organization
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search & Per-Page Limit Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-xl px-4 py-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search organization or department..."
            className="pl-9 h-8 text-xs"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>Show</span>
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value={6}>6</option>
            <option value={9}>9</option>
            <option value={12}>12</option>
            <option value={24}>24</option>
          </select>
          <span>per page</span>
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500 p-4">Loading organizations...</div>
      ) : groups.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-8 text-center text-sm text-slate-500">
          No Organizations created yet. Click <strong>Create Organization</strong>{" "}
          to add your first Organization and Departments.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((group) => (
            <div
              key={group.organizationName}
              className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-blue-50 text-[#2874f0] flex items-center justify-center shrink-0">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {group.organizationName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        {group.companies.length > 0 && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-medium border-blue-200 bg-blue-50 text-blue-700"
                          >
                            {group.companies.length}{" "}
                            {group.companies.length === 1 ? "Company" : "Companies"}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className="text-[10px] font-medium"
                        >
                          {group.departments.length +
                            group.companies.reduce((s, c) => s + c.departments.length, 0)}{" "}
                          Depts
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Link
                      href={`/dashboard/org/view?name=${encodeURIComponent(group.organizationName)}`}
                      aria-label={`View tree for ${group.organizationName}`}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-slate-500 hover:text-slate-900"
                      onClick={() => openEditModal(group)}
                      aria-label={`Edit ${group.organizationName}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-slate-500 hover:text-red-600"
                      onClick={() => handleDeleteOrg(group.organizationName)}
                      aria-label={`Delete ${group.organizationName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Companies inside Organization (Optional) */}
                {group.companies.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Companies
                    </p>
                    {group.companies.map((comp) => (
                      <div
                        key={comp._id}
                        className={`rounded-lg border p-2.5 space-y-1.5 ${
                          comp.isActive
                            ? "border-slate-200/80 bg-slate-50/70"
                            : "border-dashed border-slate-200 bg-slate-50/30 opacity-70"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Briefcase className="h-3 w-3 text-blue-600 shrink-0" />
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {comp.name}
                              </span>
                              {comp.code && (
                                <span className="rounded bg-white border border-slate-200 px-1 py-0.2 text-[9px] font-mono font-semibold text-slate-600">
                                  {comp.code}
                                </span>
                              )}
                              {!comp.isActive && (
                                <span className="text-[9px] font-semibold text-rose-600">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500">
                              <span className="inline-flex items-center gap-1 truncate">
                                <Crown className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                                {comp.primaryCeo ? comp.primaryCeo.name : "No CEO"}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 shrink-0">
                                <Users className="h-2.5 w-2.5 text-slate-400" />
                                {comp.employeeCount}
                              </span>
                            </div>
                          </div>
                          {canManageCompanies && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingToOrg(group.organizationName);
                                  setQuickDeptCompanyId(comp._id);
                                  setQuickDeptName("");
                                }}
                                className="p-1 rounded text-blue-600 hover:bg-blue-50"
                                title="Add department to company"
                                aria-label={`Add department to ${comp.name}`}
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditCompanyModal(group.organizationName, comp)}
                                className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
                                title="Edit company"
                                aria-label={`Edit ${comp.name}`}
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCompany(comp)}
                                className="p-1 rounded text-slate-500 hover:bg-slate-200/60"
                                title={comp.isActive ? "Deactivate company" : "Activate company"}
                                aria-label={`Toggle ${comp.name}`}
                              >
                                <Power
                                  className={`h-3 w-3 ${
                                    comp.isActive ? "text-amber-600" : "text-emerald-600"
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCompany(comp)}
                                className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                                title="Delete company"
                                aria-label={`Delete ${comp.name}`}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        {comp.departments.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {comp.departments.map((dept) => (
                              <span
                                key={dept._id}
                                className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                              >
                                {dept.name}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDept(dept._id, dept.name)}
                                  className="text-slate-400 hover:text-red-600"
                                  aria-label={`Remove ${dept.name}`}
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Direct / Organization-level Departments */}
                {group.departments.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    {group.companies.length > 0 && (
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Direct Departments
                      </p>
                    )}
                    {group.departments.map((dept) => (
                      <div
                        key={dept._id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-medium text-slate-700 truncate">
                          {dept.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteDept(dept._id, dept.name)}
                          className="text-slate-400 hover:text-red-600 shrink-0"
                          aria-label={`Remove ${dept.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canManageCompanies && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1 h-8 text-xs font-medium"
                    onClick={() => openCreateCompanyModal(group.organizationName)}
                  >
                    <Briefcase className="mr-1 h-3.5 w-3.5" />
                    Add Company
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs font-medium"
                  onClick={() => {
                    setAddingToOrg(group.organizationName);
                    setQuickDeptCompanyId("");
                    setQuickDeptName("");
                  }}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Dept
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Footer */}
      {meta.total > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-xl px-4 py-2.5 text-xs text-slate-600">
          <span>
            Showing{" "}
            <strong>
              {(meta.page - 1) * meta.limit + 1}
            </strong>{" "}
            to{" "}
            <strong>
              {Math.min(meta.page * meta.limit, meta.total)}
            </strong>{" "}
            of <strong>{meta.total}</strong> organizations
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-1" />
              Prev
            </Button>
            <span className="font-medium text-slate-700">
              Page {meta.page} of {meta.totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* Edit Organization Modal */}
      <Dialog
        open={Boolean(editingGroup)}
        onOpenChange={(open) => {
          if (!open) setEditingGroup(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Organization
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update Organization Name and add, edit, or remove Departments.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdate} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Organization Name</Label>
              <Input
                value={editOrgName}
                onChange={(e) => setEditOrgName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Departments</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs px-2"
                  onClick={() =>
                    setEditDepts((prev) => [...prev, { name: "" }])
                  }
                >
                  <Plus className="mr-1 h-3 w-3" />
                  Add Department
                </Button>
              </div>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {editDepts.map((dept, idx) => (
                  <div key={dept._id ?? `new-${idx}`} className="flex items-center gap-2">
                    <Input
                      value={dept.name}
                      onChange={(e) => {
                        const next = [...editDepts];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setEditDepts(next);
                      }}
                      placeholder="Department Name"
                      required
                    />
                    {editDepts.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0 text-slate-500 hover:text-red-600"
                        onClick={() =>
                          setEditDepts((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingGroup(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Department to Existing Organization */}
      <Dialog
        open={Boolean(addingToOrg)}
        onOpenChange={(open) => {
          if (!open) {
            setAddingToOrg(null);
            setQuickDeptCompanyId("");
          }
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-sm bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Add Department
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Add a new department inside <strong>{addingToOrg}</strong>.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickAddDept} className="space-y-3 pt-2">
            {(() => {
              const targetGroup = groups.find((g) => g.organizationName === addingToOrg);
              const orgCompanies = targetGroup?.companies ?? [];
              if (orgCompanies.length === 0) return null;
              return (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Company (Optional)</Label>
                  <select
                    value={quickDeptCompanyId}
                    onChange={(e) => setQuickDeptCompanyId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    <option value="">Organization-level (No company)</option>
                    {orgCompanies.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                        {c.code ? ` (${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })()}
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Department Name</Label>
              <Input
                value={quickDeptName}
                onChange={(e) => setQuickDeptName(e.target.value)}
                placeholder="e.g. Sales"
                required
              />
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddingToOrg(null);
                  setQuickDeptCompanyId("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                Add Department
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Company Modal */}
      <Dialog
        open={Boolean(companyModalOrg)}
        onOpenChange={(open) => {
          if (!open) {
            setCompanyModalOrg(null);
            setEditingCompany(null);
          }
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-sm bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {editingCompany ? "Edit Company" : "Add Company"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {editingCompany
                ? `Update company inside ${companyModalOrg}.`
                : `Create a new company under ${companyModalOrg}. Assign its primary CEO in Admin Setup.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCompany} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Company Name</Label>
              <Input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. HBG Retail"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Company Code (Optional)</Label>
              <Input
                value={companyCode}
                onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
                placeholder="e.g. RETL"
                maxLength={20}
              />
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCompanyModalOrg(null);
                  setEditingCompany(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {editingCompany ? "Save Changes" : "Create Company"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
