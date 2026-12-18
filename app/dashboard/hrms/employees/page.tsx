"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Building2,
  Eye,
  FileText,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";
import type { SessionUser } from "@/types/auth.types";

interface EmployeeRow {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  email: string;
  mobile?: string;
  dob?: string;
  gender?: string;
  joiningDate: string;
  employmentType: "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN";
  status: "ACTIVE" | "PROBATION" | "ON_LEAVE" | "NOTICE" | "EXITED";
  designation: string;
  position?: string;
  tier?: string;
  hierarchyLevel?: number;
  organizationName?: string;
  orgUnitId?: string | null;
  departmentName?: string;
  branch?: string;
  teamName?: string;
  reportingTo?: string | null;
  reportingToName?: string;
  baseSalary?: number | string;
  bankDetails?: {
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
    ifsc?: string;
  };
  emergencyContact?: {
    name?: string;
    relation?: string;
    phone?: string;
  };
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

interface UserOption {
  _id: string;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  orgUnitName?: string;
}

interface ProfileDetailResponse {
  profile: EmployeeRow & {
    reportingManager?: {
      _id: string;
      name: string;
      email: string;
      tier: string;
      hierarchyLevel: number;
    } | null;
  };
  assignments: {
    _id: string;
    changeType: string;
    organizationName?: string;
    designation: string;
    branch?: string;
    teamName?: string;
    effectiveFrom: string;
    effectiveUntil?: string | null;
    reason?: string;
  }[];
  documents: {
    _id: string;
    title: string;
    category: string;
    fileUrl: string;
    verified: boolean;
    createdAt: string;
  }[];
}

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PROBATION: "border-amber-200 bg-amber-50 text-amber-700",
  ON_LEAVE: "border-sky-200 bg-sky-50 text-sky-700",
  NOTICE: "border-orange-200 bg-orange-50 text-orange-700",
  EXITED: "border-slate-200 bg-slate-100 text-slate-600",
};

const STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "PROBATION", label: "Probation" },
  { value: "ON_LEAVE", label: "On Leave" },
  { value: "NOTICE", label: "Notice Period" },
  { value: "EXITED", label: "Exited" },
];

const TYPE_OPTIONS = [
  { value: "ALL", label: "All Types" },
  { value: "FULL_TIME", label: "Full Time" },
  { value: "PART_TIME", label: "Part Time" },
  { value: "CONTRACT", label: "Contract" },
  { value: "INTERN", label: "Intern" },
];

export default function HrmsEmployeesPage() {
  const queryClient = useQueryClient();
  const noopFetchNext = () => {};

  // Filters
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");

  const [statusSearch, setStatusSearch] = useState("");
  const [typeSearch, setTypeSearch] = useState("");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const [mgrSearch, setMgrSearch] = useState("");

  // Modals & Sheet
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<EmployeeRow | null>(null);
  const [transferRow, setTransferRow] = useState<EmployeeRow | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const [cFullName, setCFullName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cMobile, setCMobile] = useState("");
  const [cPassword, setCPassword] = useState("");
  const [cDesignation, setCDesignation] = useState("");
  const [cTier, setCTier] = useState<"MANAGER" | "TEAM_LEAD" | "STAFF">("STAFF");
  const [cEmpType, setCEmpType] = useState<"FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN">("FULL_TIME");
  const [cStatus, setCStatus] = useState<"ACTIVE" | "PROBATION">("ACTIVE");
  const [cJoiningDate, setCJoiningDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [cOrgUnitId, setCOrgUnitId] = useState("");
  const [cReportingTo, setCReportingTo] = useState("");
  const [cBranch, setCBranch] = useState("");
  const [cTeamName, setCTeamName] = useState("");
  const [cBaseSalary, setCBaseSalary] = useState("50000");

  // Edit form state
  const [eFullName, setEFullName] = useState("");
  const [eMobile, setEMobile] = useState("");
  const [eDesignation, setEDesignation] = useState("");
  const [eStatus, setEStatus] = useState<EmployeeRow["status"]>("ACTIVE");
  const [eEmpType, setEEmpType] = useState<EmployeeRow["employmentType"]>("FULL_TIME");
  const [eBranch, setEBranch] = useState("");
  const [eTeamName, setETeamName] = useState("");
  const [eBaseSalary, setEBaseSalary] = useState("");
  const [eBankName, setEBankName] = useState("");
  const [eAccountNumber, setEAccountNumber] = useState("");
  const [eIfsc, setEIfsc] = useState("");

  // Transfer form state
  const [tChangeType, setTChangeType] = useState<
    "TRANSFER" | "PROMOTION" | "MANAGER_CHANGE" | "OFFBOARDING"
  >("TRANSFER");
  const [tOrgUnitId, setTOrgUnitId] = useState("");
  const [tDesignation, setTDesignation] = useState("");
  const [tReportingTo, setTReportingTo] = useState("");
  const [tEffectiveFrom, setTEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [tReason, setTReason] = useState("");

  // Document add form state
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState<
    "ID_PROOF" | "OFFER_LETTER" | "CONTRACT" | "TAX" | "OTHER"
  >("OFFER_LETTER");
  const [docUrl, setDocUrl] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed to fetch session");
      return res.json();
    },
  });

  const actor = meData?.user;
  const actorLevel = actor?.hierarchyLevel ?? 7;
  const canCreate = actorLevel <= 5;

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const { data: usersRes } = useQuery<{ users: UserOption[] }>({
    queryKey: ["hrms-users-options"],
    queryFn: async () => {
      const res = await fetch("/api/v1/users/list?limit=200");
      if (!res.ok) return { users: [] };
      return res.json();
    },
  });

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "hrms_employees_table",
    initialPageSize: 10,
    initialSorting: [{ id: "employeeId", desc: false }],
  });

  const { data, isLoading } = useQuery<{
    employees: EmployeeRow[];
    total: number;
    pageCount: number;
  }>({
    queryKey: [
      "hrms-employees",
      apiParams,
      statusFilter,
      typeFilter,
      orgFilter,
      deptFilter,
    ],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
        employmentType: typeFilter,
        organizationName: orgFilter,
        orgUnitId: deptFilter,
      });
      if (apiParams.sort) qs.set("sort", apiParams.sort);
      if (apiParams.order) qs.set("order", apiParams.order);

      const res = await fetch(`/api/v1/hrms/employees?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to load employees");
      }
      return res.json();
    },
  });

  const { data: profileData, isLoading: isProfileLoading } =
    useQuery<ProfileDetailResponse>({
      queryKey: ["hrms-employee-profile", viewingId],
      enabled: !!viewingId,
      queryFn: async () => {
        const res = await fetch(`/api/v1/hrms/employees/${viewingId}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? "Failed to load profile");
        }
        return res.json();
      },
    });

  // Select options
  const orgFilterOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        (orgRes?.units ?? [])
          .map((u) => u.organizationName?.trim() || "")
          .filter(Boolean)
      )
    ).sort();
    const list = [
      { value: "ALL", label: "All Organisations" },
      ...names.map((n) => ({ value: n, label: n })),
    ];
    return orgSearch
      ? list.filter((i) => i.label.toLowerCase().includes(orgSearch.toLowerCase()))
      : list;
  }, [orgRes, orgSearch]);

  const deptFilterOptions = useMemo(() => {
    const units = (orgRes?.units ?? []).filter((u) =>
      orgFilter === "ALL" ? true : (u.organizationName || "") === orgFilter
    );
    const list = [
      { value: "ALL", label: "All Departments" },
      ...units.map((u) => ({
        value: u._id,
        label: u.organizationName ? `${u.name} (${u.organizationName})` : u.name,
      })),
    ];
    return deptSearch
      ? list.filter((i) => i.label.toLowerCase().includes(deptSearch.toLowerCase()))
      : list;
  }, [orgRes, orgFilter, deptSearch]);

  const deptSelectOptions = useMemo(() => {
    const list = (orgRes?.units ?? []).map((u) => ({
      value: u._id,
      label: u.organizationName ? `${u.name} · ${u.organizationName}` : u.name,
    }));
    return deptSearch
      ? list.filter((i) => i.label.toLowerCase().includes(deptSearch.toLowerCase()))
      : list;
  }, [orgRes, deptSearch]);

  const managerSelectOptions = useMemo(() => {
    const list = (usersRes?.users ?? [])
      .filter((u) => u.hierarchyLevel >= 1 && u.hierarchyLevel <= 6)
      .map((u) => ({
        value: u._id,
        label: `${u.name} (L${u.hierarchyLevel} · ${u.tier}${
          u.orgUnitName ? ` · ${u.orgUnitName}` : ""
        })`,
      }));
    return mgrSearch
      ? list.filter((i) => i.label.toLowerCase().includes(mgrSearch.toLowerCase()))
      : list;
  }, [usersRes, mgrSearch]);

  const filteredStatusOptions = useMemo(
    () =>
      statusSearch
        ? STATUS_OPTIONS.filter((s) =>
            s.label.toLowerCase().includes(statusSearch.toLowerCase())
          )
        : STATUS_OPTIONS,
    [statusSearch]
  );

  const filteredTypeOptions = useMemo(
    () =>
      typeSearch
        ? TYPE_OPTIONS.filter((t) =>
            t.label.toLowerCase().includes(typeSearch.toLowerCase())
          )
        : TYPE_OPTIONS,
    [typeSearch]
  );

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: cFullName,
          email: cEmail,
          mobile: cMobile,
          password: cPassword || undefined,
          designation: cDesignation,
          tier: cTier,
          employmentType: cEmpType,
          status: cStatus,
          joiningDate: cJoiningDate,
          orgUnitId: cOrgUnitId || null,
          reportingTo: cReportingTo || null,
          branch: cBranch,
          teamName: cTeamName,
          baseSalary: Number(cBaseSalary) || 0,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to onboard employee");
      toast.success("Employee onboarded successfully");
      setIsCreateOpen(false);
      setCFullName("");
      setCEmail("");
      setCMobile("");
      setCPassword("");
      setCDesignation("");
      queryClient.invalidateQueries({ queryKey: ["hrms-employees"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-dashboard"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to onboard");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (row: EmployeeRow) => {
    setEditingRow(row);
    setEFullName(row.fullName);
    setEMobile(row.mobile ?? "");
    setEDesignation(row.designation);
    setEStatus(row.status);
    setEEmpType(row.employmentType);
    setEBranch(row.branch ?? "");
    setETeamName(row.teamName ?? "");
    setEBaseSalary(
      typeof row.baseSalary === "number" ? String(row.baseSalary) : ""
    );
    setEBankName(row.bankDetails?.bankName ?? "");
    setEAccountNumber(row.bankDetails?.accountNumber ?? "");
    setEIfsc(row.bankDetails?.ifsc ?? "");
  };

  const handleUpdateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: eFullName,
        mobile: eMobile,
        designation: eDesignation,
        status: eStatus,
        employmentType: eEmpType,
        branch: eBranch,
        teamName: eTeamName,
      };
      if (eBaseSalary !== "" && !Number.isNaN(Number(eBaseSalary))) {
        payload.baseSalary = Number(eBaseSalary);
      }
      if (eBankName || eAccountNumber || eIfsc) {
        payload.bankDetails = {
          bankName: eBankName,
          accountNumber: eAccountNumber,
          ifsc: eIfsc,
        };
      }
      const res = await fetch(`/api/v1/hrms/employees/${editingRow._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to update employee");
      toast.success("Employee updated");
      setEditingRow(null);
      queryClient.invalidateQueries({ queryKey: ["hrms-employees"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-employee-profile"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSubmitting(false);
    }
  };

  const openTransferModal = (row: EmployeeRow) => {
    setTransferRow(row);
    setTChangeType("TRANSFER");
    setTOrgUnitId(row.orgUnitId ?? "");
    setTDesignation(row.designation);
    setTReportingTo(row.reportingTo ?? "");
    setTEffectiveFrom(new Date().toISOString().slice(0, 10));
    setTReason("");
  };

  const handleTransferEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferRow) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/hrms/employees/${transferRow._id}/transfer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            changeType: tChangeType,
            orgUnitId: tOrgUnitId || null,
            designation: tDesignation || undefined,
            reportingTo: tReportingTo || null,
            effectiveFrom: tEffectiveFrom,
            reason: tReason,
          }),
        }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Transfer failed");
      toast.success("Assignment history updated");
      setTransferRow(null);
      queryClient.invalidateQueries({ queryKey: ["hrms-employees"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-employee-profile"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-dashboard"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/hrms/employees/${viewingId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: docTitle,
          category: docCategory,
          fileUrl: docUrl,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to add document");
      toast.success("Document recorded");
      setDocTitle("");
      setDocUrl("");
      queryClient.invalidateQueries({
        queryKey: ["hrms-employee-profile", viewingId],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add document");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!viewingId) return;
    try {
      const res = await fetch(
        `/api/v1/hrms/employees/${viewingId}/documents?docId=${encodeURIComponent(
          docId
        )}`,
        { method: "DELETE" }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to delete document");
      toast.success("Document removed");
      queryClient.invalidateQueries({
        queryKey: ["hrms-employee-profile", viewingId],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const columns = useMemo<ColumnDef<EmployeeRow>[]>(
    () => [
      {
        accessorKey: "employeeId",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Employee" />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900 text-sm">
                {row.original.fullName}
              </span>
              <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                {row.original.employeeId}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "designation",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Role & Tier" />
        ),
        cell: ({ row }) => (
          <div>
            <p className="text-xs font-medium text-slate-800">
              {row.original.designation}
            </p>
            <p className="text-[11px] text-slate-500">
              L{row.original.hierarchyLevel ?? 7} · {row.original.tier ?? "STAFF"} ·{" "}
              {row.original.employmentType.replace("_", " ")}
            </p>
          </div>
        ),
      },
      {
        id: "organization",
        header: "Organisation / Dept",
        cell: ({ row }) => (
          <div>
            <p className="text-xs font-medium text-slate-800">
              {row.original.departmentName || "Unassigned"}
            </p>
            <p className="text-[11px] text-slate-500">
              {row.original.organizationName || "—"}
              {row.original.reportingToName
                ? ` · Reports to: ${row.original.reportingToName}`
                : ""}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "joiningDate",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Joining Date" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">
            {row.original.joiningDate}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={`text-[10px] font-semibold ${
              STATUS_COLORS[row.original.status] ?? STATUS_COLORS.ACTIVE
            }`}
          >
            {row.original.status}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => {
          const isSelf = actor?.id === row.original.userId;
          const canManageRow =
            !isSelf &&
            (actorLevel <= 1 ||
              (actorLevel < (row.original.hierarchyLevel ?? 7)));
          return (
            <div className="flex items-center justify-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setViewingId(row.original._id)}
                title="View profile & history"
              >
                <Eye className="h-3.5 w-3.5" />
              </Button>
              {canManageRow && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openEditModal(row.original)}
                    title="Edit employee"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openTransferModal(row.original)}
                    title="Transfer / Promote / Offboard"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [actor?.id, actorLevel]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Employee Management
            </h1>
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700 text-[11px]"
            >
              <ShieldCheck className="h-3 w-3 mr-1" />
              RBAC Scoped
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manage employee profiles, reporting lines, transfers, promotions, and documents.
          </p>
        </div>

        {canCreate && (
          <Button
            onClick={() => setIsCreateOpen(true)}
            className="bg-slate-900 hover:bg-slate-800 text-white h-9"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Onboard Employee
          </Button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <InfiniteScrollSelect
          value={orgFilter}
          onChange={(val) => {
            setOrgFilter(val || "ALL");
            setDeptFilter("ALL");
          }}
          onSearchChange={setOrgSearch}
          options={orgFilterOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Organisations"
          selectedLabel={
            orgFilterOptions.find((o) => o.value === orgFilter)?.label
          }
        />
        <InfiniteScrollSelect
          value={deptFilter}
          onChange={(val) => setDeptFilter(val || "ALL")}
          onSearchChange={setDeptSearch}
          options={deptFilterOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Departments"
          selectedLabel={
            deptFilterOptions.find((d) => d.value === deptFilter)?.label
          }
        />
        <InfiniteScrollSelect
          value={statusFilter}
          onChange={(val) => setStatusFilter(val || "ALL")}
          onSearchChange={setStatusSearch}
          options={filteredStatusOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Statuses"
          selectedLabel={
            STATUS_OPTIONS.find((s) => s.value === statusFilter)?.label
          }
        />
        <InfiniteScrollSelect
          value={typeFilter}
          onChange={(val) => setTypeFilter(val || "ALL")}
          onSearchChange={setTypeSearch}
          options={filteredTypeOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Types"
          selectedLabel={
            TYPE_OPTIONS.find((t) => t.value === typeFilter)?.label
          }
        />
      </div>

      <DataTable
        columns={columns}
        data={data?.employees ?? []}
        totalCount={data?.total ?? 0}
        pageCount={data?.pageCount ?? 1}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name, email, employee ID, designation..."
        isLoading={isLoading}
        ariaLabel="HRMS Employee Directory"
      />

      {/* Onboard Employee Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Onboard Employee</DialogTitle>
            <DialogDescription>
              Creates the employee&apos;s HRMS profile, login credentials, and initial onboarding assignment.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateEmployee} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Full Name *</Label>
                <Input
                  required
                  value={cFullName}
                  onChange={(e) => setCFullName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Official Email *</Label>
                <Input
                  type="email"
                  required
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="aarav@company.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mobile</Label>
                <Input
                  value={cMobile}
                  onChange={(e) => setCMobile(e.target.value)}
                  placeholder="+91 98..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Temporary Password</Label>
                <Input
                  type="password"
                  value={cPassword}
                  onChange={(e) => setCPassword(e.target.value)}
                  placeholder="Min 6 chars (auto if blank)"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Designation *</Label>
                <Input
                  required
                  value={cDesignation}
                  onChange={(e) => setCDesignation(e.target.value)}
                  placeholder="e.g. Senior Developer"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Hierarchy Tier *</Label>
                <select
                  value={cTier}
                  onChange={(e) =>
                    setCTier(e.target.value as "MANAGER" | "TEAM_LEAD" | "STAFF")
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  {actorLevel < 5 && <option value="MANAGER">Manager (L5)</option>}
                  {actorLevel < 6 && (
                    <option value="TEAM_LEAD">Team Lead (L6)</option>
                  )}
                  <option value="STAFF">Staff (L7)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Department / Org Unit</Label>
                <InfiniteScrollSelect
                  value={cOrgUnitId}
                  onChange={(val) => setCOrgUnitId(val)}
                  onSearchChange={setDeptSearch}
                  options={deptSelectOptions}
                  fetchNextPage={noopFetchNext}
                  placeholder="Select department..."
                  selectedLabel={
                    deptSelectOptions.find((d) => d.value === cOrgUnitId)?.label
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Reporting Manager</Label>
                <InfiniteScrollSelect
                  value={cReportingTo}
                  onChange={(val) => setCReportingTo(val)}
                  onSearchChange={setMgrSearch}
                  options={managerSelectOptions}
                  fetchNextPage={noopFetchNext}
                  placeholder="Select manager..."
                  selectedLabel={
                    managerSelectOptions.find((m) => m.value === cReportingTo)
                      ?.label
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Employment Type</Label>
                <select
                  value={cEmpType}
                  onChange={(e) =>
                    setCEmpType(e.target.value as EmployeeRow["employmentType"])
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="FULL_TIME">Full Time</option>
                  <option value="PART_TIME">Part Time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="INTERN">Intern</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <select
                  value={cStatus}
                  onChange={(e) =>
                    setCStatus(e.target.value as "ACTIVE" | "PROBATION")
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="PROBATION">Probation</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Joining Date</Label>
                <Input
                  type="date"
                  value={cJoiningDate}
                  onChange={(e) => setCJoiningDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Monthly Base Salary (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={cBaseSalary}
                  onChange={(e) => setCBaseSalary(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Branch / Location</Label>
                <Input
                  value={cBranch}
                  onChange={(e) => setCBranch(e.target.value)}
                  placeholder="e.g. Mumbai HQ"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Team Name</Label>
                <Input
                  value={cTeamName}
                  onChange={(e) => setCTeamName(e.target.value)}
                  placeholder="e.g. Platform Core"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 hover:bg-slate-800 text-white"
              >
                {submitting ? "Onboarding..." : "Onboard Employee"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Employee Dialog */}
      <Dialog
        open={!!editingRow}
        onOpenChange={(open) => !open && setEditingRow(null)}
      >
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Employee Profile</DialogTitle>
            <DialogDescription>
              {editingRow?.fullName} ({editingRow?.employeeId})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateEmployee} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input
                  required
                  value={eFullName}
                  onChange={(e) => setEFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mobile</Label>
                <Input
                  value={eMobile}
                  onChange={(e) => setEMobile(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Designation</Label>
                <Input
                  required
                  value={eDesignation}
                  onChange={(e) => setEDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <select
                  value={eStatus}
                  onChange={(e) =>
                    setEStatus(e.target.value as EmployeeRow["status"])
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="PROBATION">Probation</option>
                  <option value="ON_LEAVE">On Leave</option>
                  <option value="NOTICE">Notice</option>
                  <option value="EXITED">Exited</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Employment Type</Label>
                <select
                  value={eEmpType}
                  onChange={(e) =>
                    setEEmpType(e.target.value as EmployeeRow["employmentType"])
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="FULL_TIME">Full Time</option>
                  <option value="PART_TIME">Part Time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="INTERN">Intern</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Base Salary (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={eBaseSalary}
                  onChange={(e) => setEBaseSalary(e.target.value)}
                  placeholder="Protected if masked"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <Input
                  value={eBranch}
                  onChange={(e) => setEBranch(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Team Name</Label>
                <Input
                  value={eTeamName}
                  onChange={(e) => setETeamName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Bank Name</Label>
                <Input
                  value={eBankName}
                  onChange={(e) => setEBankName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Account Number</Label>
                <Input
                  value={eAccountNumber}
                  onChange={(e) => setEAccountNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>IFSC Code</Label>
                <Input
                  value={eIfsc}
                  onChange={(e) => setEIfsc(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingRow(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 hover:bg-slate-800 text-white"
              >
                {submitting ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer / Promote / Offboard Dialog */}
      <Dialog
        open={!!transferRow}
        onOpenChange={(open) => !open && setTransferRow(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Transfer, Promote or Offboard</DialogTitle>
            <DialogDescription>
              Updates {transferRow?.fullName}&apos;s assignment while preserving historical records.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransferEmployee} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Action Type *</Label>
              <select
                value={tChangeType}
                onChange={(e) =>
                  setTChangeType(
                    e.target.value as
                      | "TRANSFER"
                      | "PROMOTION"
                      | "MANAGER_CHANGE"
                      | "OFFBOARDING"
                  )
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="TRANSFER">Department / Org Transfer</option>
                <option value="PROMOTION">Promotion / Role Change</option>
                <option value="MANAGER_CHANGE">Reporting Manager Change</option>
                <option value="OFFBOARDING">Offboarding (Exit)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Target Department</Label>
              <InfiniteScrollSelect
                value={tOrgUnitId}
                onChange={(val) => setTOrgUnitId(val)}
                onSearchChange={setDeptSearch}
                options={deptSelectOptions}
                fetchNextPage={noopFetchNext}
                placeholder="Keep or select new department..."
                selectedLabel={
                  deptSelectOptions.find((d) => d.value === tOrgUnitId)?.label
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Target Reporting Manager</Label>
              <InfiniteScrollSelect
                value={tReportingTo}
                onChange={(val) => setTReportingTo(val)}
                onSearchChange={setMgrSearch}
                options={managerSelectOptions}
                fetchNextPage={noopFetchNext}
                placeholder="Keep or select new manager..."
                selectedLabel={
                  managerSelectOptions.find((m) => m.value === tReportingTo)
                    ?.label
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>New Designation</Label>
                <Input
                  value={tDesignation}
                  onChange={(e) => setTDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Effective Date *</Label>
                <Input
                  type="date"
                  required
                  value={tEffectiveFrom}
                  onChange={(e) => setTEffectiveFrom(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reason / Audit Note *</Label>
              <Input
                required
                value={tReason}
                onChange={(e) => setTReason(e.target.value)}
                placeholder="Mandatory audit justification..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransferRow(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 hover:bg-slate-800 text-white"
              >
                {submitting ? "Processing..." : "Confirm Change"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Employee Profile, History & Documents Side Sheet */}
      <Sheet
        open={!!viewingId}
        onOpenChange={(open) => !open && setViewingId(null)}
      >
        <SheetContent className="sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {profileData?.profile.fullName ?? "Employee Profile"}
            </SheetTitle>
            <SheetDescription>
              {profileData?.profile.employeeId} ·{" "}
              {profileData?.profile.designation}
            </SheetDescription>
          </SheetHeader>

          {isProfileLoading || !profileData ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Loading employee record...
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              {/* Profile Details */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-slate-500" />
                    Organisational Placement
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] ${
                      STATUS_COLORS[profileData.profile.status] ??
                      STATUS_COLORS.ACTIVE
                    }`}
                  >
                    {profileData.profile.status}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-slate-600">
                  <div>
                    <span className="text-slate-400 block">Organisation</span>
                    <span className="font-medium text-slate-800">
                      {profileData.profile.organizationName || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Department</span>
                    <span className="font-medium text-slate-800">
                      {profileData.profile.departmentName || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Reporting Manager</span>
                    <span className="font-medium text-slate-800">
                      {profileData.profile.reportingManager?.name ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Joining Date</span>
                    <span className="font-mono text-slate-800">
                      {profileData.profile.joiningDate}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Base Salary</span>
                    <span className="font-mono text-slate-800">
                      {typeof profileData.profile.baseSalary === "number"
                        ? `₹${profileData.profile.baseSalary.toLocaleString(
                            "en-IN"
                          )}`
                        : String(profileData.profile.baseSalary ?? "Restricted")}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Mobile</span>
                    <span className="text-slate-800">
                      {profileData.profile.mobile || "—"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Assignment History */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Employment & Transfer History
                </h4>
                {profileData.assignments.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No assignment history recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {profileData.assignments.map((a) => (
                      <div
                        key={a._id}
                        className="rounded-lg border border-slate-200 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <Badge
                            variant="outline"
                            className="text-[10px] border-slate-200 bg-slate-50"
                          >
                            {a.changeType}
                          </Badge>
                          <span className="font-mono text-[11px] text-slate-400">
                            {a.effectiveFrom}
                            {a.effectiveUntil ? ` → ${a.effectiveUntil}` : " → Present"}
                          </span>
                        </div>
                        <p className="font-medium text-slate-800 mt-1.5">
                          {a.designation}
                          {a.organizationName ? ` · ${a.organizationName}` : ""}
                        </p>
                        {a.reason && (
                          <p className="text-slate-500 mt-0.5">{a.reason}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Documents */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  Employee Documents
                </h4>
                <div className="space-y-2">
                  {profileData.documents.map((doc) => (
                    <div
                      key={doc._id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-slate-900 hover:underline truncate block"
                        >
                          {doc.title}
                        </a>
                        <span className="text-[10px] text-slate-500">
                          {doc.category}
                        </span>
                      </div>
                      {actor?.id !== profileData.profile.userId && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-rose-600"
                          onClick={() => handleDeleteDocument(doc._id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>

                {actor?.id !== profileData.profile.userId && (
                  <form
                    onSubmit={handleAddDocument}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-slate-800">
                      Attach Document Record
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        required
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Document title"
                        className="h-8 text-xs bg-white"
                      />
                      <select
                        value={docCategory}
                        onChange={(e) =>
                          setDocCategory(
                            e.target.value as
                              | "ID_PROOF"
                              | "OFFER_LETTER"
                              | "CONTRACT"
                              | "TAX"
                              | "OTHER"
                          )
                        }
                        className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="OFFER_LETTER">Offer Letter</option>
                        <option value="ID_PROOF">ID Proof</option>
                        <option value="CONTRACT">Contract</option>
                        <option value="TAX">Tax</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        required
                        value={docUrl}
                        onChange={(e) => setDocUrl(e.target.value)}
                        placeholder="https://... or /uploads/..."
                        className="h-8 text-xs bg-white"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={submitting}
                        className="h-8 bg-slate-900 hover:bg-slate-800 text-white shrink-0"
                      >
                        Add
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
