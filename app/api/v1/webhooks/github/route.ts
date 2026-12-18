import { NextResponse, type NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getGitHubPushPullLogModel } from "@/models/Task";
import { getTenantModel } from "@/models/Tenant";
import { getGitHubActivityModel } from "@/models/ExecutiveMetrics";

function verifyGitHubSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) return true;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-hub-signature-256");
  if (!verifyGitHubSignature(rawBody, sig)) {
    return NextResponse.json({ error: "Invalid GitHub signature" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const event = req.headers.get("x-github-event") ?? "push";
  const { searchParams } = new URL(req.url);
  const tenantIdParam = searchParams.get("tenantId");

  const conn = await getCoreConnection();
  const Tenant = getTenantModel(conn);

  let tenantId: Types.ObjectId | null = null;
  if (tenantIdParam && Types.ObjectId.isValid(tenantIdParam)) {
    tenantId = new Types.ObjectId(tenantIdParam);
  } else {
    const defaultTenant = await Tenant.findOne({ isActive: true }).select("_id").lean();
    if (defaultTenant) tenantId = new Types.ObjectId(String(defaultTenant._id));
  }

  if (!tenantId) {
    return NextResponse.json({ error: "No active tenant found" }, { status: 404 });
  }

  const GitHubLog = getGitHubPushPullLogModel(conn);
  const GitHubActivity = getGitHubActivityModel(conn);

  const repoObj = payload.repository as { full_name?: string; name?: string } | undefined;
  const repoName = repoObj?.full_name || repoObj?.name || "unknown/repo";

  if (event === "push") {
    const ref = String(payload.ref ?? "refs/heads/main");
    const branch = ref.replace("refs/heads/", "");
    const pusher = payload.pusher as { name?: string } | undefined;
    interface GitHubCommitPayload {
      id?: string;
      message?: string;
      timestamp?: string;
      author?: { name?: string; username?: string };
      added?: string[];
      modified?: string[];
      removed?: string[];
    }
    const commits: GitHubCommitPayload[] = Array.isArray(payload.commits)
      ? (payload.commits as GitHubCommitPayload[])
      : [];

    const headCommit = payload.head_commit as GitHubCommitPayload | undefined;

    const list = commits.length > 0 ? commits : headCommit ? [headCommit] : [];
    for (const c of list) {
      const devName = c.author?.name || pusher?.name || "GitHub Developer";
      const ghUser = c.author?.username || pusher?.name || "github-user";
      const filesCount =
        (c.added?.length ?? 0) + (c.modified?.length ?? 0) + (c.removed?.length ?? 0);

      await GitHubLog.create({
        tenantId,
        developerName: devName,
        githubUsername: ghUser,
        hierarchyLevel: 7,
        department: "ENGINEERING",
        repo: repoName,
        branch,
        actionType: "PUSH",
        commitSha: (c.id ?? "").slice(0, 7),
        commitMessage: c.message || "Code pushed to repository",
        filesChanged: Math.max(1, filesCount),
        source: "GITHUB_WEBHOOK",
        status: "SUCCESS",
        eventAt: c.timestamp ? new Date(c.timestamp) : new Date(),
      });

      await GitHubActivity.findOneAndUpdate(
        { tenantId, githubUsername: ghUser, repo: repoName },
        {
          $setOnInsert: { employeeName: devName, ciPassRate: 100 },
          $inc: { commitsPushed: 1 },
        },
        { upsert: true }
      );
    }

    return NextResponse.json({ ok: true, event: "push", logged: list.length });
  }

  if (event === "pull_request") {
    const action = String(payload.action ?? "opened");
    const pr = payload.pull_request as {
      title?: string;
      merged?: boolean;
      additions?: number;
      deletions?: number;
      changed_files?: number;
      merge_commit_sha?: string;
      head?: { ref?: string };
      user?: { login?: string };
    } | undefined;

    const isMerged = action === "closed" && Boolean(pr?.merged);
    const actionType = isMerged ? "PR_MERGED" : "PR_OPENED";
    const ghUser = pr?.user?.login || "github-user";

    await GitHubLog.create({
      tenantId,
      developerName: ghUser,
      githubUsername: ghUser,
      hierarchyLevel: 7,
      department: "ENGINEERING",
      repo: repoName,
      branch: pr?.head?.ref || "main",
      actionType,
      commitSha: (pr?.merge_commit_sha ?? "").slice(0, 7),
      commitMessage: `PR (${action}): ${pr?.title || "Pull Request"}`,
      filesChanged: pr?.changed_files ?? 1,
      linesAdded: pr?.additions ?? 0,
      linesDeleted: pr?.deletions ?? 0,
      source: "GITHUB_WEBHOOK",
      status: "SUCCESS",
      eventAt: new Date(),
    });

    if (isMerged) {
      await GitHubActivity.findOneAndUpdate(
        { tenantId, githubUsername: ghUser, repo: repoName },
        {
          $setOnInsert: { employeeName: ghUser, ciPassRate: 100 },
          $inc: {
            prsMerged: 1,
            linesAdded: pr?.additions ?? 0,
            linesDeleted: pr?.deletions ?? 0,
          },
        },
        { upsert: true }
      );
    }

    return NextResponse.json({ ok: true, event: "pull_request", actionType });
  }

  return NextResponse.json({ ok: true, ignoredEvent: event });
}
