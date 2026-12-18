export interface FlatOrgUnit {
  _id: string;
  name: string;
  organizationName: string;
}

interface GroupedOrgResponse {
  data?: {
    organizationName: string;
    departments?: { _id: string; name: string }[];
  }[];
  units?: FlatOrgUnit[];
}

/**
 * Fetches /api/v1/org and flattens grouped { organizationName, departments[] }
 * into a clean list of { _id, name, organizationName } for HRMS filters & selectors.
 */
export async function fetchFlatOrgUnits(): Promise<{ units: FlatOrgUnit[] }> {
  const res = await fetch("/api/v1/org?limit=50");
  if (!res.ok) return { units: [] };
  const body = (await res.json()) as GroupedOrgResponse;

  if (Array.isArray(body.units)) {
    return { units: body.units };
  }

  const units: FlatOrgUnit[] = [];
  for (const org of body.data ?? []) {
    const orgName = org.organizationName?.trim() || "";
    for (const dept of org.departments ?? []) {
      units.push({
        _id: String(dept._id),
        name: dept.name,
        organizationName: orgName,
      });
    }
  }
  return { units };
}
