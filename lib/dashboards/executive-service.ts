import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getChannelRevenueModel,
  getExpenseRecordModel,
  getGitHubActivityModel,
} from "@/models/ExecutiveMetrics";
import { getLeadModel } from "@/models/Lead";
import { getTaskModel } from "@/models/Task";
import { getUserModel } from "@/models/User";
import { seedInitialLeadsIfEmpty } from "@/lib/crm/lead-service";

export async function getExecutiveDashboardData(tenantId: string) {
  await seedInitialLeadsIfEmpty(tenantId);

  const conn = await getCoreConnection();
  const ChannelRevenue = getChannelRevenueModel(conn);
  const ExpenseRecord = getExpenseRecordModel(conn);
  const GitHubActivity = getGitHubActivityModel(conn);
  const Lead = getLeadModel(conn);
  const Task = getTaskModel(conn);
  const User = getUserModel(conn);

  // Seed initial ChannelRevenue, ExpenseRecord, GitHubActivity if empty
  const [chCount, expCount, ghCount] = await Promise.all([
    ChannelRevenue.countDocuments({ tenantId }),
    ExpenseRecord.countDocuments({ tenantId }),
    GitHubActivity.countDocuments({ tenantId }),
  ]);

  if (chCount === 0) {
    await ChannelRevenue.insertMany([
      {
        tenantId,
        category: "SOCIAL",
        channelName: "Meta FB / IG Lead Ads",
        ordersCount: 42,
        bookedSales: 128000,
        invoicedRevenue: 114000,
        cashCollected: 98500,
        marketplaceFees: 0,
        returnsAmount: 2400,
        branchName: "Mumbai HQ",
      },
      {
        tenantId,
        category: "SOCIAL",
        channelName: "WhatsApp & Google Ads",
        ordersCount: 29,
        bookedSales: 86500,
        invoicedRevenue: 79000,
        cashCollected: 71200,
        marketplaceFees: 0,
        returnsAmount: 1200,
        branchName: "Delhi North",
      },
      {
        tenantId,
        category: "SHOPPING",
        channelName: "Amazon SP-API",
        ordersCount: 164,
        bookedSales: 242000,
        invoicedRevenue: 229500,
        cashCollected: 210400,
        marketplaceFees: 26400,
        returnsAmount: 8900,
        branchName: "Mumbai HQ",
      },
      {
        tenantId,
        category: "SHOPPING",
        channelName: "Flipkart & Shopify",
        ordersCount: 118,
        bookedSales: 174000,
        invoicedRevenue: 165000,
        cashCollected: 152800,
        marketplaceFees: 18200,
        returnsAmount: 6100,
        branchName: "Bengaluru Tech",
      },
      {
        tenantId,
        category: "MANUAL",
        channelName: "Manual Sales & Direct B2B",
        ordersCount: 36,
        bookedSales: 318000,
        invoicedRevenue: 294000,
        cashCollected: 261000,
        marketplaceFees: 0,
        returnsAmount: 0,
        branchName: "Mumbai HQ",
      },
      {
        tenantId,
        category: "SAAS_AMC",
        channelName: "GPS / SaaS Renewals & AMC",
        ordersCount: 84,
        bookedSales: 146000,
        invoicedRevenue: 146000,
        cashCollected: 138500,
        marketplaceFees: 0,
        returnsAmount: 0,
        branchName: "Delhi North",
      },
    ]);
  }

  if (expCount === 0) {
    await ExpenseRecord.insertMany([
      { tenantId, category: "COGS", label: "Hardware & GPS Inventory COGS", amount: 312000, status: "APPROVED", branchName: "Mumbai HQ" },
      { tenantId, category: "BRANCH_EXPENSE", label: "Branch Operations & Warehouses", amount: 84500, status: "APPROVED", branchName: "Delhi North" },
      { tenantId, category: "EMPLOYEE_EXPENSE", label: "Field Travel & Reimbursements", amount: 28400, status: "APPROVED", branchName: "Bengaluru Tech" },
      { tenantId, category: "PAYROLL_AGG", label: "Aggregated Department Payroll", amount: 245000, status: "APPROVED", branchName: "Mumbai HQ" },
    ]);
  }

  if (ghCount === 0) {
    await GitHubActivity.insertMany([
      {
        tenantId,
        employeeName: "Devika Joshi",
        githubUsername: "devika-joshi",
        repo: "novacrm-core",
        commitsPushed: 48,
        linesAdded: 4120,
        linesDeleted: 1290,
        prsMerged: 14,
        reviewsCompleted: 19,
        sprintTasksClosed: 16,
        ciPassRate: 98,
      },
      {
        tenantId,
        employeeName: "Siddharth Rao",
        githubUsername: "sid-cto",
        repo: "emp-telemetry-worker",
        commitsPushed: 27,
        linesAdded: 2340,
        linesDeleted: 810,
        prsMerged: 9,
        reviewsCompleted: 31,
        sprintTasksClosed: 11,
        ciPassRate: 100,
      },
    ]);
  }

  const [channels, expenses, github, leads, tasks, users] = await Promise.all([
    ChannelRevenue.find({ tenantId }).lean(),
    ExpenseRecord.find({ tenantId, status: "APPROVED" }).lean(),
    GitHubActivity.find({ tenantId }).sort({ commitsPushed: -1 }).lean(),
    Lead.find({ tenantId }).lean(),
    Task.find({ tenantId }).lean(),
    User.find({ tenantId, isActive: true }).select("-passwordHash").lean(),
  ]);

  const totalsByCategory = {
    SOCIAL: { booked: 0, invoiced: 0, cash: 0, orders: 0 },
    SHOPPING: { booked: 0, invoiced: 0, cash: 0, orders: 0 },
    MANUAL: { booked: 0, invoiced: 0, cash: 0, orders: 0 },
    SAAS_AMC: { booked: 0, invoiced: 0, cash: 0, orders: 0 },
  };

  let totalBookedSales = 0;
  let totalInvoicedRevenue = 0;
  let totalCashCollected = 0;
  let totalMarketplaceFees = 0;

  for (const ch of channels) {
    totalsByCategory[ch.category].booked += ch.bookedSales;
    totalsByCategory[ch.category].invoiced += ch.invoicedRevenue;
    totalsByCategory[ch.category].cash += ch.cashCollected;
    totalsByCategory[ch.category].orders += ch.ordersCount;
    totalBookedSales += ch.bookedSales;
    totalInvoicedRevenue += ch.invoicedRevenue;
    totalCashCollected += ch.cashCollected;
    totalMarketplaceFees += ch.marketplaceFees;
  }

  const totalApprovedExpenses =
    expenses.reduce((s, e) => s + e.amount, 0) + totalMarketplaceFees;
  const netProfitLoss = totalInvoicedRevenue - totalApprovedExpenses;
  const netCashPosition = totalCashCollected - totalApprovedExpenses;

  // Lead conversion funnel
  const stageCounts = { New: 0, Qualified: 0, Proposal: 0, Won: 0, Lost: 0 };
  for (const l of leads) {
    stageCounts[l.status] = (stageCounts[l.status] ?? 0) + 1;
  }
  const conversionRate =
    leads.length > 0 ? Math.round((stageCounts.Won / leads.length) * 100) : 0;

  // Staff Ranking Leaderboard across Sales, Engineering, Operations
  const staffRanking = users
    .filter((u) => u.hierarchyLevel >= 3)
    .map((u) => {
      const ownedLeads = leads.filter((l) => l.ownerName === u.name);
      const salesClosed = ownedLeads
        .filter((l) => l.status === "Won")
        .reduce((s, l) => s + l.value, 0);
      const userTasks = tasks.filter((t) => t.assigneeName === u.name);
      const tasksCompleted = userTasks.filter((t) => t.status === "COMPLETED").length;
      const gh = github.find((g) => g.employeeName === u.name);
      const commits = gh?.commitsPushed ?? 0;
      const prsMerged = gh?.prsMerged ?? 0;

      const score = Math.min(
        100,
        55 +
          Math.min(25, Math.round(salesClosed / 5000)) +
          tasksCompleted * 8 +
          Math.min(20, Math.round(commits / 3))
      );

      return {
        id: String(u._id),
        name: u.name,
        roleTitle: u.roleTitle,
        department: u.department,
        salesClosed,
        tasksCompleted,
        commits,
        prsMerged,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  // Branch Performance Matrix
  const branchNames = Array.from(new Set(channels.map((c) => c.branchName)));
  const branchMatrix = branchNames.map((branch) => {
    const bChannels = channels.filter((c) => c.branchName === branch);
    const bExpenses = expenses.filter((e) => e.branchName === branch);
    const rev = bChannels.reduce((s, c) => s + c.invoicedRevenue, 0);
    const exp =
      bExpenses.reduce((s, e) => s + e.amount, 0) +
      bChannels.reduce((s, c) => s + c.marketplaceFees, 0);
    return {
      branch,
      orders: bChannels.reduce((s, c) => s + c.ordersCount, 0),
      revenue: rev,
      expenses: exp,
      netPnl: rev - exp,
    };
  });

  return {
    summary: {
      totalBookedSales,
      totalInvoicedRevenue,
      totalCashCollected,
      totalApprovedExpenses,
      netProfitLoss,
      netCashPosition,
      leadsCaptured: leads.length,
      conversionRate,
      tasksTotal: tasks.length,
      tasksCompleted: tasks.filter((t) => t.status === "COMPLETED").length,
    },
    totalsByCategory,
    channels,
    expenses,
    github,
    funnel: stageCounts,
    staffRanking,
    branchMatrix,
  };
}
