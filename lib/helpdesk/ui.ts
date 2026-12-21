export function toTicketSlug(subject: string): string {
  return subject
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function formatWorkingDuration(ms: number): string {
  if (!ms || ms < 0) return "0m";
  const totalMins = Math.floor(ms / 60_000);
  if (totalMins < 1) return "< 1m";
  const days = Math.floor(totalMins / (60 * 24));
  const hrs = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins}m`);
  return parts.join(" ");
}

export function formatSlaCountdown(dueAt?: string | Date | null, prefix = "Due in"): { text: string; overdue: boolean; urgent: boolean } {
  if (!dueAt) return { text: "No SLA", overdue: false, urgent: false };
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const mins = Math.round(diffMs / 60_000);
  if (mins <= 0) {
    const absMins = Math.abs(mins);
    if (absMins < 60) return { text: `Overdue ${absMins}m`, overdue: true, urgent: true };
    const hrs = Math.round(absMins / 60);
    return { text: `Overdue ${hrs}h`, overdue: true, urgent: true };
  }
  if (mins < 60) return { text: `${prefix} ${mins}m`, overdue: false, urgent: mins <= 30 };
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return {
    text: remM > 0 ? `${prefix} ${hrs}h ${remM}m` : `${prefix} ${hrs}h`,
    overdue: false,
    urgent: hrs < 2,
  };
}

export const STATUS_BADGE: Record<string, string> = {
  OPEN: "bg-blue-50 text-blue-700 border-blue-200",
  REPLIED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ON_HOLD: "bg-amber-50 text-amber-700 border-amber-200",
  RESOLVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CLOSED: "bg-slate-100 text-slate-600 border-slate-200",
  OVERDUE: "bg-red-50 text-red-700 border-red-200",
};

export const PRIORITY_BADGE: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
  MEDIUM: "bg-sky-50 text-sky-700 border-sky-200",
  HIGH: "bg-orange-50 text-orange-700 border-orange-200",
  URGENT: "bg-red-50 text-red-700 border-red-200",
};
