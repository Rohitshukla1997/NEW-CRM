"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Webhook,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";

interface GitHubLogItem {
  _id: string;
  userId?: string | null;
  developerName: string;
  githubUsername: string;
  hierarchyLevel: number;
  department: string;
  repo: string;
  branch: string;
  actionType: "PUSH" | "PULL" | "PR_OPENED" | "PR_MERGED";
  commitSha: string;
  commitMessage: string;
  filesChanged: number;
  linesAdded: number;
  linesDeleted: number;
  linkedTaskId?: string | null;
  linkedTaskTitle: string;
  source: "MANUAL" | "GITHUB_WEBHOOK" | "GIT_LOCAL";
  status: "SUCCESS" | "CONFLICT" | "FAILED";
  eventAt: string;
}

interface RecentTaskOption {
  id: string;
  title: string;
  department: string;
}

const ACTION_STYLES: Record<string, string> = {
  PUSH: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PULL: "bg-sky-50 text-sky-700 border-sky-200",
  PR_OPENED: "bg-amber-50 text-amber-700 border-amber-200",
  PR_MERGED: "bg-purple-50 text-purple-700 border-purple-200",
};

const SOURCE_STYLES: Record<string, string> = {
  GITHUB_WEBHOOK: "bg-slate-900 text-white border-slate-900",
  GIT_LOCAL: "bg-blue-50 text-blue-700 border-blue-200",
  MANUAL: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function GitHubPushPullLogsPage() {
  const queryClient = useQueryClient();

  const [actionFilter, setActionFilter] = useState("ALL");
  const [repoFilter, setRepoFilter] = useState("ALL");
  const [syncingGit, setSyncingGit] = useState(false);

  // Webhook info modal
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false);

  // Log Push/Pull modal
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [actionType, setActionType] = useState<"PUSH" | "PULL" | "PR_OPENED" | "PR_MERGED">("PUSH");
  const [repo, setRepo] = useState("crm-new/core");
  const [branch, setBranch] = useState("main");
  const [githubUsername, setGithubUsername] = useState("");
  const [commitSha, setCommitSha] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [filesChanged, setFilesChanged] = useState("1");
  const [linesAdded, setLinesAdded] = useState("25");
  const [linesDeleted, setLinesDeleted] = useState("5");
  const [linkedTaskId, setLinkedTaskId] = useState("");
  const [savingLog, setSavingLog] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-github-logs-table",
    initialPageSize: 10,
  });

  const { data: logsData, isLoading } = useQuery<{
    data: GitHubLogItem[];
    meta: { total: number };
    stats: {
      total: number;
      pushes: number;
      pulls: number;
      prsMerged: number;
      linesChanged: number;
    };
    repos: string[];
    recentTasks: RecentTaskOption[];
    actor: {
      id: string;
      name: string;
      roleTitle: string;
      hierarchyLevel: number;
      department: string;
    };
  }>({
    queryKey: ["github-push-pull-logs", apiParams, actionFilter, repoFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        actionType: actionFilter,
        repo: repoFilter,
      });
      const res = await fetch(`/api/v1/tasks/github?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load GitHub logs");
      return res.json();
    },
  });

  const stats = logsData?.stats ?? {
    total: 0,
    pushes: 0,
    pulls: 0,
    prsMerged: 0,
    linesChanged: 0,
  };
  const repos = logsData?.repos ?? [];
  const recentTasks = logsData?.recentTasks ?? [];
  const actor = logsData?.actor;

  const handleSyncLocalGit = async () => {
    setSyncingGit(true);
    try {
      const res = await fetch("/api/v1/tasks/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "sync_local_git" }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to sync local git log");
        return;
      }
      toast.success(
        json.syncedCount > 0
          ? `Synced ${json.syncedCount} new commits from branch ${json.branch}`
          : `Already up to date with branch ${json.branch}`
      );
      await queryClient.invalidateQueries({ queryKey: ["github-push-pull-logs"] });
    } finally {
      setSyncingGit(false);
    }
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repo.trim() || !commitMessage.trim()) {
      toast.error("Repository and message are required");
      return;
    }
    setSavingLog(true);
    try {
      const res = await fetch("/api/v1/tasks/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "manual",
          actionType,
          repo: repo.trim(),
          branch: branch.trim() || "main",
          githubUsername: githubUsername.trim(),
          commitSha: commitSha.trim(),
          commitMessage: commitMessage.trim(),
          filesChanged: Math.max(0, Number(filesChanged) || 0),
          linesAdded: Math.max(0, Number(linesAdded) || 0),
          linesDeleted: Math.max(0, Number(linesDeleted) || 0),
          linkedTaskId: linkedTaskId || null,
          status: "SUCCESS",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to log GitHub activity");
        return;
      }
      toast.success(`${actionType} activity logged`);
      setLogDialogOpen(false);
      setCommitMessage("");
      setCommitSha("");
      setLinkedTaskId("");
      await queryClient.invalidateQueries({ queryKey: ["github-push-pull-logs"] });
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteLog = async (item: GitHubLogItem) => {
    if (!confirm(`Delete log "${item.commitMessage}"?`)) return;
    const res = await fetch(`/api/v1/tasks/github?id=${item._id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to delete log");
      return;
    }
    toast.success("Log deleted");
    await queryClient.invalidateQueries({ queryKey: ["github-push-pull-logs"] });
  };

  const copyWebhookUrl = () => {
    const url = `${window.location.origin}/api/v1/webhooks/github`;
    navigator.clipboard.writeText(url);
    toast.success("Webhook URL copied to clipboard");
  };

  const columns = useMemo<ColumnDef<GitHubLogItem>[]>(
    () => [
      {
        accessorKey: "actionType",
        header: "Action",
        cell: ({ row }) => {
          const act = row.original.actionType;
          const Icon =
            act === "PUSH"
              ? ArrowUpFromLine
              : act === "PULL"
                ? ArrowDownToLine
                : act === "PR_MERGED"
                  ? GitMerge
                  : GitPullRequest;
          return (
            <Badge
              variant="outline"
              className={`text-xs font-semibold gap-1 ${ACTION_STYLES[act] ?? ""}`}
            >
              <Icon className="h-3 w-3" />
              {act.replace("_", " ")}
            </Badge>
          );
        },
      },
      {
        accessorKey: "developerName",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Developer" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-slate-900">
                {row.original.developerName}
              </span>
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 bg-indigo-50 text-indigo-700 border-indigo-200"
              >
                L{row.original.hierarchyLevel ?? 7}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              @{row.original.githubUsername || "dev"} · {row.original.department}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "repo",
        header: "Repository & Branch",
        cell: ({ row }) => (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-800">{row.original.repo}</p>
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono text-slate-700">
              <GitBranch className="h-3 w-3" />
              {row.original.branch}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "commitMessage",
        header: "Commit / Details",
        cell: ({ row }) => (
          <div className="space-y-1 max-w-[280px]">
            <p className="text-sm text-slate-900 truncate" title={row.original.commitMessage}>
              {row.original.commitMessage}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {row.original.commitSha && (
                <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-700">
                  <GitCommitHorizontal className="h-3 w-3" />
                  {row.original.commitSha}
                </span>
              )}
              {row.original.linkedTaskTitle && (
                <Badge
                  variant="outline"
                  className="text-[10px] bg-blue-50 text-blue-700 border-blue-200 max-w-[180px] truncate"
                >
                  Task: {row.original.linkedTaskTitle}
                </Badge>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "diff",
        header: "Changes",
        cell: ({ row }) => (
          <div className="text-xs whitespace-nowrap space-y-0.5">
            <div>
              <span className="text-emerald-600 font-medium">+{row.original.linesAdded}</span>{" "}
              <span className="text-rose-600 font-medium">-{row.original.linesDeleted}</span>
            </div>
            <p className="text-[11px] text-slate-500">
              {row.original.filesChanged} {row.original.filesChanged === 1 ? "file" : "files"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "eventAt",
        header: "Source & Time",
        cell: ({ row }) => (
          <div className="space-y-1">
            <Badge
              variant="outline"
              className={`text-[10px] ${SOURCE_STYLES[row.original.source] ?? ""}`}
            >
              {row.original.source.replace("_", " ")}
            </Badge>
            <p className="text-[11px] text-slate-500 whitespace-nowrap">
              {new Date(row.original.eventAt).toLocaleString("en-IN", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => {
          const canDelete =
            actor &&
            (actor.hierarchyLevel <= 2 || row.original.userId === actor.id);
          return (
            <div className="flex items-center justify-center">
              {canDelete && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleDeleteLog(row.original)}
                  title="Delete log"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [actor]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-[#2874f0]" />
              GitHub Push / Pull &amp; Dev Logs
            </h1>
            {actor && (
              <Badge
                variant="outline"
                className="bg-slate-900 text-white border-slate-900 text-xs font-medium"
              >
                <ShieldCheck className="h-3 w-3 mr-1" />
                L{actor.hierarchyLevel} · {actor.roleTitle}
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Track IT &amp; Development team code pushes, pulls, PR merges, local git commits, and live GitHub webhook logs.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => setWebhookDialogOpen(true)}
          >
            <Webhook className="h-4 w-4" />
            Webhook Setup
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleSyncLocalGit}
            disabled={syncingGit}
          >
            <RefreshCw className={`h-4 w-4 ${syncingGit ? "animate-spin" : ""}`} />
            {syncingGit ? "Syncing..." : "Sync Local Git"}
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={() => setLogDialogOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Log Push / Pull
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Git Events</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Code Pushes</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.pushes}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-sky-600">Code Pulls</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.pulls}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-purple-600">PRs Merged</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.prsMerged}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-600">Lines Changed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.linesChanged}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={actionFilter} onValueChange={(v) => setActionFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[165px] h-9 text-xs">
            <SelectValue placeholder="All Actions">
              {actionFilter === "ALL" ? "All Actions" : actionFilter.replace("_", " ")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Actions</SelectItem>
            <SelectItem value="PUSH">PUSH</SelectItem>
            <SelectItem value="PULL">PULL</SelectItem>
            <SelectItem value="PR_OPENED">PR OPENED</SelectItem>
            <SelectItem value="PR_MERGED">PR MERGED</SelectItem>
          </SelectContent>
        </Select>

        <Select value={repoFilter} onValueChange={(v) => setRepoFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[210px] h-9 text-xs">
            <SelectValue placeholder="All Repositories">
              {repoFilter === "ALL" ? "All Repositories" : repoFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Repositories</SelectItem>
            {repos.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <DataTable
          columns={columns}
          data={logsData?.data ?? []}
          pageCount={Math.max(
            1,
            Math.ceil((logsData?.meta?.total ?? 0) / pagination.pageSize)
          )}
          totalCount={logsData?.meta?.total ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search developer, repo, branch, commit SHA, or task..."
          isLoading={isLoading}
        />
      </div>

      {/* Log Push / Pull Dialog */}
      <Dialog open={logDialogOpen} onOpenChange={setLogDialogOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Log GitHub Push / Pull Activity</DialogTitle>
            <DialogDescription>
              Record a code push, pull, or PR event and optionally link it to a Task.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLog} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Action Type</Label>
                <Select
                  value={actionType}
                  onValueChange={(v) =>
                    setActionType(v as "PUSH" | "PULL" | "PR_OPENED" | "PR_MERGED")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUSH">PUSH (Code Push)</SelectItem>
                    <SelectItem value="PULL">PULL (Code Pull)</SelectItem>
                    <SelectItem value="PR_OPENED">PR OPENED</SelectItem>
                    <SelectItem value="PR_MERGED">PR MERGED</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>GitHub Username</Label>
                <Input
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                  placeholder="e.g. ronny-dev"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Repository</Label>
                <Input
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="e.g. org/crm-core"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <Input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="e.g. main, feat/hrms"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Commit / Action Message</Label>
              <Input
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="e.g. feat: fix attendance payroll calculation"
                required
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Commit SHA</Label>
                <Input
                  value={commitSha}
                  onChange={(e) => setCommitSha(e.target.value)}
                  placeholder="Auto"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Files</Label>
                <Input
                  type="number"
                  min={0}
                  value={filesChanged}
                  onChange={(e) => setFilesChanged(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">+ Lines</Label>
                <Input
                  type="number"
                  min={0}
                  value={linesAdded}
                  onChange={(e) => setLinesAdded(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">- Lines</Label>
                <Input
                  type="number"
                  min={0}
                  value={linesDeleted}
                  onChange={(e) => setLinesDeleted(e.target.value)}
                />
              </div>
            </div>

            {recentTasks.length > 0 && (
              <div className="space-y-1.5">
                <Label>Link to Task (Optional)</Label>
                <Select
                  value={linkedTaskId}
                  onValueChange={(v) => setLinkedTaskId(v ?? "")}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None">
                      {recentTasks.find((t) => t.id === linkedTaskId)?.title ?? "None"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {recentTasks.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.title} ({t.department})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLogDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingLog}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {savingLog ? "Saving..." : "Save Git Log"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Webhook Setup Dialog */}
      <Dialog open={webhookDialogOpen} onOpenChange={setWebhookDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-[#2874f0]" />
              GitHub Webhook Integration
            </DialogTitle>
            <DialogDescription>
              Automatically log every GitHub push and pull request into this table.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs text-slate-600">
            <div className="space-y-1.5">
              <Label>Payload URL</Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={
                    typeof window !== "undefined"
                      ? `${window.location.origin}/api/v1/webhooks/github`
                      : "/api/v1/webhooks/github"
                  }
                  className="font-mono text-xs"
                />
                <Button type="button" variant="outline" size="icon" onClick={copyWebhookUrl}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>Content type: <code>application/json</code></li>
              <li>Events: <strong>Just the push event</strong> or <strong>Pushes + Pull requests</strong></li>
              <li>Optional secret: set <code>GITHUB_WEBHOOK_SECRET</code> in your <code>.env</code></li>
              <li>Or click <strong>Sync Local Git</strong> anytime to import commits from the workspace repo.</li>
            </ul>
          </div>
          <DialogFooter>
            <Button onClick={() => setWebhookDialogOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
