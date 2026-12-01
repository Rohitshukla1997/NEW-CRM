import type { DateRange } from "react-day-picker";
import type { DataTableApiParams } from "@/hooks/use-data-table";

export type LeadStatus = "New" | "Qualified" | "Proposal" | "Won" | "Lost";

export interface CrmLead {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  value: number;
  status: LeadStatus;
  owner: string;
  source: string;
  createdAt: string; // ISO date YYYY-MM-DD
}

export const INITIAL_CRM_LEADS: CrmLead[] = [
  {
    id: "LD-1042",
    name: "Elena Rostova",
    company: "Apex Cloud Systems",
    email: "elena@apexcloud.io",
    phone: "+1 (415) 890-2311",
    value: 48500,
    status: "Proposal",
    owner: "Marcus Vance",
    source: "Inbound Demo",
    createdAt: "2026-11-28",
  },
  {
    id: "LD-1041",
    name: "Liam Chen",
    company: "Vertex Logistics",
    email: "l.chen@vertexlog.com",
    phone: "+1 (312) 544-9810",
    value: 32000,
    status: "Qualified",
    owner: "Sarah Jenkins",
    source: "LinkedIn",
    createdAt: "2026-11-27",
  },
  {
    id: "LD-1040",
    name: "Sophia Patel",
    company: "Helios FinTech",
    email: "sophia.p@helios.co",
    phone: "+1 (646) 712-4490",
    value: 92000,
    status: "Won",
    owner: "Marcus Vance",
    source: "Partner Referral",
    createdAt: "2026-11-25",
  },
  {
    id: "LD-1039",
    name: "Noah Lindqvist",
    company: "Nordic BioLabs",
    email: "noah@nordicbio.se",
    phone: "+46 8 501 240 10",
    value: 19500,
    status: "New",
    owner: "Priya Nair",
    source: "Website Form",
    createdAt: "2026-11-24",
  },
  {
    id: "LD-1038",
    name: "Maya Al-Mansoor",
    company: "Crescent Retail Group",
    email: "maya@crescentretail.ae",
    phone: "+971 4 319 8821",
    value: 64000,
    status: "Proposal",
    owner: "Sarah Jenkins",
    source: "Outbound",
    createdAt: "2026-11-22",
  },
  {
    id: "LD-1037",
    name: "Daniel Brooks",
    company: "Ironclad Security",
    email: "dbrooks@ironclad.sec",
    phone: "+1 (512) 903-1122",
    value: 27400,
    status: "Lost",
    owner: "Priya Nair",
    source: "Webinar",
    createdAt: "2026-11-20",
  },
  {
    id: "LD-1036",
    name: "Chloe Moreau",
    company: "Lumiere Studio",
    email: "chloe@lumiere.fr",
    phone: "+33 1 42 68 55 00",
    value: 15800,
    status: "Qualified",
    owner: "Marcus Vance",
    source: "Inbound Demo",
    createdAt: "2026-11-18",
  },
  {
    id: "LD-1035",
    name: "Ethan Gallagher",
    company: "Redwood Health",
    email: "ethan@redwoodhealth.org",
    phone: "+1 (617) 332-8712",
    value: 115000,
    status: "Won",
    owner: "Sarah Jenkins",
    source: "Enterprise Event",
    createdAt: "2026-11-15",
  },
  {
    id: "LD-1034",
    name: "Aiko Takahashi",
    company: "Kuroda Robotics",
    email: "aiko@kuroda.jp",
    phone: "+81 3 5550 1920",
    value: 53000,
    status: "New",
    owner: "Priya Nair",
    source: "Partner Referral",
    createdAt: "2026-11-14",
  },
  {
    id: "LD-1033",
    name: "Lucas Silva",
    company: "Solstice Energy",
    email: "lucas@solstice.energy",
    phone: "+55 11 3090 4412",
    value: 41200,
    status: "Qualified",
    owner: "Marcus Vance",
    source: "Outbound",
    createdAt: "2026-11-12",
  },
  {
    id: "LD-1032",
    name: "Hannah Abbott",
    company: "Cobalt Manufacturing",
    email: "habbott@cobaltmfg.com",
    phone: "+1 (216) 774-0912",
    value: 36800,
    status: "Proposal",
    owner: "Sarah Jenkins",
    source: "LinkedIn",
    createdAt: "2026-11-10",
  },
  {
    id: "LD-1031",
    name: "Omar Farooq",
    company: "Zeta Commerce",
    email: "omar@zetacommerce.io",
    phone: "+44 20 7946 0921",
    value: 22900,
    status: "New",
    owner: "Priya Nair",
    source: "Website Form",
    createdAt: "2026-11-08",
  },
];

export interface LeadsQueryResult {
  rows: CrmLead[];
  totalCount: number;
  statusCounts: Record<LeadStatus | "All", number>;
}

export async function queryCrmLeads(
  allLeads: CrmLead[],
  params: DataTableApiParams & {
    status?: LeadStatus | "All";
    dateRange?: DateRange;
  }
): Promise<LeadsQueryResult> {
  // Simulate lightweight network latency for realistic TanStack Query behavior
  await new Promise((resolve) => setTimeout(resolve, 120));

  const statusCounts: Record<LeadStatus | "All", number> = {
    All: allLeads.length,
    New: 0,
    Qualified: 0,
    Proposal: 0,
    Won: 0,
    Lost: 0,
  };

  for (const lead of allLeads) {
    statusCounts[lead.status] += 1;
  }

  let filtered = allLeads.filter((lead) => {
    if (params.status && params.status !== "All" && lead.status !== params.status) {
      return false;
    }

    if (params.search) {
      const q = params.search.toLowerCase();
      const matches =
        lead.id.toLowerCase().includes(q) ||
        lead.name.toLowerCase().includes(q) ||
        lead.company.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        lead.owner.toLowerCase().includes(q);
      if (!matches) return false;
    }

    if (params.dateRange?.from) {
      const created = new Date(lead.createdAt + "T00:00:00");
      if (created < params.dateRange.from) return false;
      if (params.dateRange.to && created > params.dateRange.to) return false;
    }

    return true;
  });

  if (params.sort) {
    const sortKey = params.sort as keyof CrmLead;
    const dir = params.order === "desc" ? -1 : 1;
    filtered = [...filtered].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (typeof aVal === "number" && typeof bVal === "number") {
        return (aVal - bVal) * dir;
      }
      return String(aVal).localeCompare(String(bVal)) * dir;
    });
  }

  const totalCount = filtered.length;
  const start = (params.page - 1) * params.limit;
  const rows = filtered.slice(start, start + params.limit);

  return { rows, totalCount, statusCounts };
}
