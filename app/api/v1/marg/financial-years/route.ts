import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";

const CreateFySchema = z.object({
  companyId: z.string().min(1),
  label: z.string().min(4).max(20),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  isActive: z.boolean().optional(),
});

const PatchFySchema = z.object({
  companyId: z.string().min(1),
  id: z.string().min(1),
  action: z.enum(["ACTIVATE", "LOCK", "UNLOCK", "CLOSE", "REOPEN"]),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
    if (!guard.ok) return guard.response;

    const companyId = req.nextUrl.searchParams.get("companyId");
    if (!companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    await MargFinancialYearService.ensureActive(conn, guard.user.tenantId, companyId);
    const data = await MargFinancialYearService.list(conn, guard.user.tenantId, companyId);
    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load financial years" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
    if (!guard.ok) return guard.response;

    const parsed = CreateFySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: parsed.data.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const created = await MargFinancialYearService.create(conn, {
      tenantId: guard.user.tenantId,
      ...parsed.data,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create financial year" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const parsed = PatchFySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const requiredAction = parsed.data.action === "REOPEN" ? "reopen" : "update";
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: requiredAction });
    if (!guard.ok) return guard.response;

    if (
      (parsed.data.action === "CLOSE" || parsed.data.action === "REOPEN") &&
      guard.user.hierarchyLevel > 3
    ) {
      return NextResponse.json(
        { error: "Only L0-L3 executives can close or reopen a financial year." },
        { status: 403 }
      );
    }

    const conn = await getCoreConnection();
    const { companyId, id, action } = parsed.data;
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    let updated;
    if (action === "ACTIVATE") {
      updated = await MargFinancialYearService.activate(conn, guard.user.tenantId, companyId, id);
    } else if (action === "LOCK") {
      updated = await MargFinancialYearService.setLock(conn, guard.user.tenantId, companyId, id, true);
    } else if (action === "UNLOCK") {
      updated = await MargFinancialYearService.setLock(conn, guard.user.tenantId, companyId, id, false);
    } else if (action === "CLOSE") {
      updated = await MargFinancialYearService.close(conn, guard.user.tenantId, companyId, id, guard.user.id);
    } else {
      updated = await MargFinancialYearService.reopen(conn, guard.user.tenantId, companyId, id);
    }

    return NextResponse.json({ data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update financial year" },
      { status: 400 }
    );
  }
}
