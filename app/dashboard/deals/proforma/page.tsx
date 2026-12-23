import React, { Suspense } from "react";
import { getSessionUser } from "@/lib/auth/session";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getMargCompanyModel } from "@/models/MargErp";
import { listProforma } from "@/lib/marg/proforma-list";
import { ProformaClient, type ProformaClientProps } from "./proforma-client";

async function ProformaServer() {
  const user = await getSessionUser();
  if (!user) {
    return <ProformaClient />;
  }

  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const companies = await Company.find({ tenantId: user.tenantId })
    .sort({ isDefault: -1, createdAt: 1 })
    .select({ _id: 1, isDefault: 1 })
    .lean();

  const defaultCompany = companies.find((c) => c.isDefault) || companies[0];
  const initialCompanyId = defaultCompany ? String(defaultCompany._id) : "";

  if (!initialCompanyId) {
    return <ProformaClient />;
  }

  const result = await listProforma(conn, {
    tenantId: user.tenantId,
    companyId: initialCompanyId,
    page: 1,
    limit: 10,
  });

  const serializedRows = JSON.parse(JSON.stringify(result.data)) as ProformaClientProps["initialRows"];

  return (
    <ProformaClient
      initialCompanyId={initialCompanyId}
      initialRows={serializedRows}
      initialTotal={result.meta.total}
      initialPageCount={result.meta.totalPages}
    />
  );
}

export default function MargProformaPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-10 w-64 animate-pulse rounded-md bg-slate-100" />
          <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProformaServer />
    </Suspense>
  );
}
