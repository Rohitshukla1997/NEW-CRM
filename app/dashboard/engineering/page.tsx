"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { GitBranch, Code2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface IssueItem {
  _id: string;
  issueKey: string;
  title: string;
  issueType: string;
  assigneeName: string;
  sprintName: string;
  status: string;
}

interface GitHubDev {
  _id: string;
  employeeName: string;
  githubUsername: string;
  repo: string;
  commitsPushed: number;
  linesAdded: number;
  prsMerged: number;
  ciPassRate: number;
}

export default function EngineeringAndGithubPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [repo, setRepo] = useState("novacrm-core");
  const [commits, setCommits] = useState("3");

  const { data } = useQuery({
    queryKey: ["engineering-data"],
    queryFn: async () => {
      const res = await fetch("/api/v1/engineering");
      if (!res.ok) throw new Error("Failed to load engineering data");
      return (await res.json()) as {
        data: { issues: IssueItem[]; github: GitHubDev[] };
      };
    },
  });

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/engineering", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "issue", title, issueType: "TASK" }),
    });
    if (!res.ok) return;
    toast.success("Sprint task created");
    setTitle("");
    await queryClient.invalidateQueries({ queryKey: ["engineering-data"] });
  };

  const handleSyncGithubPush = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/engineering", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "github_push",
        employeeName: "Devika Joshi",
        githubUsername: "devika-joshi",
        repo,
        commits: Number(commits) || 1,
        linesAdded: 180,
        prsMerged: 1,
      }),
    });
    if (!res.ok) return;
    toast.success("GitHub push synced to Director/CEO Dashboard");
    await queryClient.invalidateQueries({ queryKey: ["engineering-data"] });
  };

  const issues = data?.data?.issues ?? [];
  const github = data?.data?.github ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Code2 className="h-5 w-5 text-[#2874f0]" />
          IT Engineering, SDLC &amp; GitHub Delivery
        </h1>
        <p className="text-sm text-slate-500">
          Sprint tasks/bugs and live GitHub push/PR sync feeding into the
          Director &amp; CEO Dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Sprint Issues */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Sprint Backlog &amp; Issues ({issues.length})
          </h2>
          <form onSubmit={handleCreateIssue} className="flex gap-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New sprint task or bug..."
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold shrink-0"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Issue
            </Button>
          </form>
          <div className="space-y-2">
            {issues.map((i) => (
              <div
                key={i._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500 mr-1.5">
                      {i.issueKey}
                    </span>
                    {i.title}
                  </p>
                  <p className="text-slate-500">
                    {i.sprintName} &middot; {i.assigneeName}
                  </p>
                </div>
                <Badge variant="outline">{i.status}</Badge>
              </div>
            ))}
          </div>
        </div>

        {/* GitHub Sync */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              GitHub Developer Activity ({github.length})
            </h2>
          </div>

          <form onSubmit={handleSyncGithubPush} className="grid grid-cols-3 gap-2">
            <Input
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              placeholder="Repo"
              required
            />
            <Input
              type="number"
              min={1}
              value={commits}
              onChange={(e) => setCommits(e.target.value)}
              placeholder="Commits"
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              Sync GitHub Push
            </Button>
          </form>

          <div className="space-y-2">
            {github.map((g) => (
              <div
                key={g._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {g.employeeName} (@{g.githubUsername})
                  </p>
                  <p className="font-mono text-slate-500">
                    {g.repo} &middot; {g.commitsPushed} commits &middot;{" "}
                    {g.prsMerged} PRs
                  </p>
                </div>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-700">
                  CI {g.ciPassRate}%
                </Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
