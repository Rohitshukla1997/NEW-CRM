import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardMargRoute } from "@/lib/marg/guard";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargGSTService, type GstReportType } from "@/lib/marg/gst.service";

const CalculateSchema = z.object({
  action: z.literal("CALCULATE"),
  companyId: z.string().min(1),
  placeOfSupply: z.string().optional(),
  partyGstin: z.string().optional(),
  supplyType: z.enum(["REGULAR", "SEZ", "EXPORT", "EXEMPT", "NIL_RATED"]).optional(),
  isRcm: z.boolean().optional(),
  invoiceDiscount: z.number().min(0).optional(),
  freight: z.number().min(0).optional(),
  otherCharges: z.number().min(0).optional(),
  crDrNote: z.number().optional(),
  roundOff: z.number().nullable().optional(),
  roundToRupee: z.boolean().optional(),
  lines: z.array(
    z.object({
      itemId: z.string().nullable().optional(),
      itemName: z.string().min(1),
      code: z.string().optional(),
      hsnCode: z.string().optional(),
      qty: z.number().positive(),
      rate: z.number().min(0),
      discountPct: z.number().min(0).max(100).optional(),
      discountAmount: z.number().min(0).optional(),
      gstPct: z.number().min(0).max(100).optional(),
      cessPct: z.number().min(0).max(100).optional(),
      isTaxInclusive: z.boolean().optional(),
    })
  ),
});

const ValidateGstinSchema = z.object({
  action: z.literal("VALIDATE_GSTIN"),
  gstin: z.string(),
});

export async function GET(req: NextRequest) {
  try {
    const companyId = req.nextUrl.searchParams.get("companyId");
    const guard = await guardMargRoute(req, {
      resourceType: "Ledger",
      action: "list",
      permission: "gst.report.view",
      companyId: companyId || undefined,
    });
    if (!guard.ok) return guard.response;
    const report = (req.nextUrl.searchParams.get("report") || "GSTR1") as GstReportType;
    const fromStr = req.nextUrl.searchParams.get("from");
    const toStr = req.nextUrl.searchParams.get("to");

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

    const data = await MargGSTService.getGstReport(conn, {
      tenantId: guard.user.tenantId,
      companyId,
      report,
      from: fromStr ? new Date(fromStr) : undefined,
      to: toStr ? new Date(toStr) : undefined,
    });

    return NextResponse.json({ report, data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load GST report" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const guard = await guardMargRoute(req, {
      resourceType: "Invoice",
      action: "read",
      permission: "gst.report.view",
      companyId: typeof raw?.companyId === "string" ? raw.companyId : undefined,
    });
    if (!guard.ok) return guard.response;
    if (raw?.action === "VALIDATE_GSTIN") {
      const v = ValidateGstinSchema.parse(raw);
      return NextResponse.json({ data: MargGSTService.validateGstin(v.gstin) });
    }

    const parsed = CalculateSchema.safeParse(raw);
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

    const defaultReg = company.gstRegistrations?.find((r) => r.isDefault) || company.gstRegistrations?.[0];
    const calc = MargGSTService.calculateInvoice({
      lines: parsed.data.lines,
      supplierGstin: defaultReg?.gstin || company.gstin,
      supplierState: defaultReg?.stateCode || company.state,
      placeOfSupply: parsed.data.placeOfSupply,
      partyGstin: parsed.data.partyGstin,
      supplyType: parsed.data.supplyType,
      isRcm: parsed.data.isRcm,
      invoiceDiscount: parsed.data.invoiceDiscount,
      freight: parsed.data.freight,
      otherCharges: parsed.data.otherCharges,
      crDrNote: parsed.data.crDrNote,
      roundOff: parsed.data.roundOff,
      roundToRupee: parsed.data.roundToRupee,
    });

    return NextResponse.json({ data: calc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to calculate GST" },
      { status: 400 }
    );
  }
}
