import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getProjectIssueModel } from "@/models/Phase4";
import { getGitHubActivityModel } from "@/models/ExecutiveMetrics";
import { guardApiRoute } from "@/lib/auth/policy";

const EngineeringPostSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("issue"),
    title: z.string().min(3),
    issueType: z.enum(["EPIC", "STORY", "TASK", "BUG"]).default("TASK"),
    assigneeName: z.string().default("Devika Joshi"),
    sprintName: z.string().default("Sprint 14"),
  }),
  z.object({
    kind: z.literal("github_push"),
    employeeName: z.string().min(2),
    githubUsername: z.string().min(2),
    repo: z.string().min(2),
    commits: z.number().int().min(1).default(1),
    linesAdded: z.number().int().min(0).default(50),
    prsMerged: z.number().int().min(0).default(0),
  }),
]);

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "ProjectIssue",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const ProjectIssue = getProjectIssueModel(conn);
  const GitHubActivity = getGitHubActivityModel(conn);

  const [issues, github] = await Promise.all([
    ProjectIssue.find({ tenantId: guard.user.tenantId })
      .sort({ createdAt: -1 })
      .lean(),
    GitHubActivity.find({ tenantId: guard.user.tenantId })
      .sort({ commitsPushed: -1 })
      .lean(),
  ]);

  return NextResponse.json({ data: { issues, github } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = EngineeringPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid engineering payload" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "ProjectIssue",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();

  if (parsed.data.kind === "github_push") {
    const GitHubActivity = getGitHubActivityModel(conn);
    const updated = await GitHubActivity.findOneAndUpdate(
      {
        tenantId: guard.user.tenantId,
        githubUsername: parsed.data.githubUsername,
        repo: parsed.data.repo,
      },
      {
        $setOnInsert: {
          employeeName: parsed.data.employeeName,
          ciPassRate: 100,
        },
        $inc: {
          commitsPushed: parsed.data.commits,
          linesAdded: parsed.data.linesAdded,
          prsMerged: parsed.data.prsMerged,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    return NextResponse.json({ data: updated }, { status: 201 });
  }

  const ProjectIssue = getProjectIssueModel(conn);
  const count = await ProjectIssue.countDocuments({ tenantId: guard.user.tenantId });
  const created = await ProjectIssue.create({
    tenantId: guard.user.tenantId,
    issueKey: `ENG-${101 + count}`,
    projectName: "NovaCRM Core",
    title: parsed.data.title,
    issueType: parsed.data.issueType,
    assigneeName: parsed.data.assigneeName,
    sprintName: parsed.data.sprintName,
    status: "IN_PROGRESS",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
