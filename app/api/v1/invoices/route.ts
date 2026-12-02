import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getInvoiceModel } from "@/models/Commerce";
import { getNumberSequenceModel } from "@/models/MasterSetting";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateInvoiceSchema = z.object({
  invoiceType: z.enum(["AUTO_ORDER", "MANUAL_INVOICE"]).default("MANUAL_INVOICE"),
  customerName: z.string().min(2),
  subtotal: z.number().min(0),
  interstate: z.boolean().default(false),
  gstPercent: z.number().min(0).max(28).default(18),
  paymentMode: z.enum(["CASH", "UPI", "CARD", "BANK_TRANSFER"]).default("UPI"),
  macIds: z.array(z.string()).default([]),
});

const RefundInvoiceSchema = z.object({
  id: z.string().min(1),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Invoice",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Invoice = getInvoiceModel(conn);

  const invoices = await Invoice.find({ tenantId: guard.user.tenantId })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ data: invoices });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid invoice" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Invoice",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Invoice = getInvoiceModel(conn);
  const NumberSequence = getNumberSequenceModel(conn);

  const seq = await NumberSequence.findOneAndUpdate(
    { tenantId: guard.user.tenantId, docType: "INVOICE" },
    { $inc: { nextNumber: 1 }, $setOnInsert: { prefix: "INV-", padding: 5 } },
    { upsert: true, returnDocument: "after" }
  );

  const invoiceNumber = `${seq.prefix}${String(seq.nextNumber).padStart(seq.padding, "0")}`;
  const taxTotal = Math.round((parsed.data.subtotal * parsed.data.gstPercent) / 100);
  const cgst = parsed.data.interstate ? 0 : Math.round(taxTotal / 2);
  const sgst = parsed.data.interstate ? 0 : taxTotal - cgst;
  const igst = parsed.data.interstate ? taxTotal : 0;
  const grandTotal = parsed.data.subtotal + taxTotal;

  const created = await Invoice.create({
    tenantId: guard.user.tenantId,
    invoiceNumber,
    invoiceType: parsed.data.invoiceType,
    customerName: parsed.data.customerName.trim(),
    subtotal: parsed.data.subtotal,
    cgst,
    sgst,
    igst,
    grandTotal,
    paymentMode: parsed.data.paymentMode,
    paymentStatus: "PAID",
    macIds: parsed.data.macIds,
    createdBy: guard.user.id,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = RefundInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid invoice id" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Invoice = getInvoiceModel(conn);
  const existing = await Invoice.findById(parsed.data.id).lean();
  if (!existing) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  // Enforce Maker-Checker on refund!
  const guard = await guardApiRoute(req, {
    resourceType: "Invoice",
    action: "refund",
    resourceId: parsed.data.id,
    createdById: existing.createdBy ? String(existing.createdBy) : undefined,
  });
  if (!guard.ok) return guard.response;

  const updated = await Invoice.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { paymentStatus: "REFUNDED" } },
    { returnDocument: "after" }
  );

  return NextResponse.json({ data: updated });
}
