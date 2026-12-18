import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getGitHubPushPullLogModel, getTaskModel } from "@/models/Task";
import { getGitHubActivityModel } from "@/models/ExecutiveMetrics";
import { guardApiRoute } from "@/lib/auth/policy";

const execFileAsync = promisify(execFile);

const CreateGitHubLogSchema = z.object({
  kind: z.enum(["manual", "sync_local_git"]).default("manual"),
  repo: z.string().min(2).max(120).optional(),
  branch: z.string().min(1).max(80).default("main"),
  actionType: z.enum(["PUSH", "PULL", "PR_OPENED", "PR_MERGED"]).default("PUSH"),
  githubUsername: z.string().max(80).optional(),
  commitSha: z.string().max(64).optional(),
  commitMessage: z.string().max(400).optional(),
  filesChanged: z.number().int().min(0).default(1),
  linesAdded: z.number().int().min(0).default(0),
  linesDeleted: z.number().int().min(0).default(0),
  linkedTaskId: z.string().optional().nullable(),
  status: z.enum(["SUCCESS", "CONFLICT", "FAILED"]).default("SUCCESS"),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const actionType = (searchParams.get("actionType") ?? "ALL").trim();
  const repo = (searchParams.get("repo") ?? "ALL").trim();

  const conn = await getCoreConnection();
  const GitHubLog = getGitHubPushPullLogModel(conn);
  const Task = getTaskModel(conn);

  const tenantObjId = new Types.ObjectId(guard.user.tenantId);
  const filter: Record<string, unknown> = { tenantId: tenantObjId };

  if (actionType && actionType !== "ALL") {
    filter.actionType = actionType;
  }
  if (repo && repo !== "ALL") {
    filter.repo = repo;
  }
  if (search) {
    filter.$or = [
      { developerName: { $regex: search, $options: "i" } },
      { githubUsername: { $regex: search, $options: "i" } },
      { repo: { $regex: search, $options: "i" } },
      { branch: { $regex: search, $options: "i" } },
      { commitMessage: { $regex: search, $options: "i" } },
      { commitSha: { $regex: search, $options: "i" } },
      { linkedTaskTitle: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total, statsAgg, repos, recentTasks] = await Promise.all([
    GitHubLog.find(filter)
      .sort({ eventAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GitHubLog.countDocuments(filter),
    GitHubLog.aggregate<{
      _id: string;
      count: number;
      lines: number;
    }>([
      { $match: { tenantId: tenantObjId } },
      {
        $group: {
          _id: "$actionType",
          count: { $sum: 1 },
          lines: { $sum: { $add: ["$linesAdded", "$linesDeleted"] } },
        },
      },
    ]),
    GitHubLog.distinct("repo", { tenantId: tenantObjId }),
    Task.find({ tenantId: tenantObjId })
      .select("_id title department status")
      .sort({ createdAt: -1 })
      .limit(40)
      .lean(),
  ]);

  const byAction = new Map(statsAgg.map((s) => [s._id, s]));
  const stats = {
    total: statsAgg.reduce((sum, s) => sum + s.count, 0),
    pushes: byAction.get("PUSH")?.count ?? 0,
    pulls: byAction.get("PULL")?.count ?? 0,
    prsMerged: byAction.get("PR_MERGED")?.count ?? 0,
    linesChanged: statsAgg.reduce((sum, s) => sum + s.lines, 0),
  };

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats,
    repos: repos.filter(Boolean).sort(),
    recentTasks: recentTasks.map((t) => ({
      id: String(t._id),
      title: t.title,
      department: t.department,
    })),
    actor: {
      id: guard.user.id,
      name: guard.user.name,
      roleTitle: guard.user.roleTitle,
      hierarchyLevel: guard.user.hierarchyLevel,
      department: guard.user.department,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateGitHubLogSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid GitHub log payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const GitHubLog = getGitHubPushPullLogModel(conn);

  if (parsed.data.kind === "sync_local_git") {
    try {
      const { stdout: branchOut } = await execFileAsync("git", [
        "rev-parse",
        "--abbrev-ref",
        "HEAD",
      ]);
      const currentBranch = branchOut.trim() || "main";

      const { stdout: logOut } = await execFileAsync("git", [
        "log",
        "-n",
        "12",
        "--pretty=format:%h|%an|%s|%aI",
      ]);

      const lines = logOut
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      let syncedCount = 0;
      const repoName = parsed.data.repo?.trim() || "crm-new/workspace";

      for (const line of lines) {
        const [sha, author, message, isoDate] = line.split("|");
        if (!sha || !message) continue;

        const exists = await GitHubLog.exists({
          tenantId: guard.user.tenantId,
          commitSha: sha,
          source: "GIT_LOCAL",
        });
        if (exists) continue;

        await GitHubLog.create({
          tenantId: guard.user.tenantId,
          userId: guard.user.id,
          developerName: author || guard.user.name,
          githubUsername: (author || guard.user.name).toLowerCase().replace(/\s+/g, ""),
          hierarchyLevel: guard.user.hierarchyLevel ?? 7,
          department: guard.user.department || "ENGINEERING",
          organizationName: guard.user.orgUnitName ?? "",
          repo: repoName,
          branch: currentBranch,
          actionType: "PUSH",
          commitSha: sha,
          commitMessage: message,
          filesChanged: 1,
          linesAdded: 0,
          linesDeleted: 0,
          source: "GIT_LOCAL",
          status: "SUCCESS",
          eventAt: isoDate ? new Date(isoDate) : new Date(),
        });
        syncedCount += 1;
      }

      return NextResponse.json({
        ok: true,
        syncedCount,
        branch: currentBranch,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `Git sync failed: ${err.message}`
              : "Git sync failed",
        },
        { status: 500 }
      );
    }
  }

  if (!parsed.data.repo?.trim()) {
    return NextResponse.json({ error: "Repository name is required" }, { status: 400 });
  }
  if (!parsed.data.commitMessage?.trim()) {
    return NextResponse.json({ error: "Commit / action message is required" }, { status: 400 });
  }

  let linkedTaskId: Types.ObjectId | null = null;
  let linkedTaskTitle = "";
  if (parsed.data.linkedTaskId && Types.ObjectId.isValid(parsed.data.linkedTaskId)) {
    const Task = getTaskModel(conn);
    const taskDoc = await Task.findOne({
      _id: parsed.data.linkedTaskId,
      tenantId: guard.user.tenantId,
    })
      .select("_id title")
      .lean();
    if (taskDoc) {
      linkedTaskId = taskDoc._id;
      linkedTaskTitle = taskDoc.title;
    }
  }

  const sha =
    parsed.data.commitSha?.trim() ||
    Math.random().toString(16).slice(2, 9);
  const ghUser =
    parsed.data.githubUsername?.trim() ||
    guard.user.name.toLowerCase().replace(/\s+/g, "");

  const created = await GitHubLog.create({
    tenantId: guard.user.tenantId,
    userId: guard.user.id,
    developerName: guard.user.name,
    githubUsername: ghUser,
    hierarchyLevel: guard.user.hierarchyLevel ?? 7,
    department: guard.user.department || "ENGINEERING",
    organizationName: guard.user.orgUnitName ?? "",
    repo: parsed.data.repo.trim(),
    branch: parsed.data.branch.trim() || "main",
    actionType: parsed.data.actionType,
    commitSha: sha,
    commitMessage: parsed.data.commitMessage.trim(),
    filesChanged: parsed.data.filesChanged,
    linesAdded: parsed.data.linesAdded,
    linesDeleted: parsed.data.linesDeleted,
    linkedTaskId,
    linkedTaskTitle,
    source: "MANUAL",
    status: parsed.data.status,
    eventAt: new Date(),
  });

  // Also keep ExecutiveMetrics GitHubActivity summary updated
  if (parsed.data.actionType === "PUSH" || parsed.data.actionType === "PR_MERGED") {
    const GitHubActivity = getGitHubActivityModel(conn);
    await GitHubActivity.findOneAndUpdate(
      {
        tenantId: guard.user.tenantId,
        githubUsername: ghUser,
        repo: parsed.data.repo.trim(),
      },
      {
        $setOnInsert: {
          employeeName: guard.user.name,
          ciPassRate: 100,
        },
        $inc: {
          commitsPushed: parsed.data.actionType === "PUSH" ? 1 : 0,
          linesAdded: parsed.data.linesAdded,
          linesDeleted: parsed.data.linesDeleted,
          prsMerged: parsed.data.actionType === "PR_MERGED" ? 1 : 0,
        },
      },
      { upsert: true }
    );
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Log id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const GitHubLog = getGitHubPushPullLogModel(conn);
  const existing = await GitHubLog.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (!existing) {
    return NextResponse.json({ error: "Log entry not found" }, { status: 404 });
  }

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  const isOwner = existing.userId && String(existing.userId) === guard.user.id;
  if (!isOwner && actorLevel > 2) {
    return NextResponse.json(
      { error: "Forbidden: only the developer or executive (L0–L2) can delete this log" },
      { status: 403 }
    );
  }

  await GitHubLog.deleteOne({ _id: existing._id });
  return NextResponse.json({ ok: true });
}
