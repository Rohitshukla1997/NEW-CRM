"use client";

import { useParams } from "next/navigation";
import { CompanyProfileForm } from "@/components/company/company-profile-form";

export default function EditCompanyPage() {
  const params = useParams<{ id: string }>();
  const companyId = params?.id || "";
  return <CompanyProfileForm mode="edit" companyId={companyId} />;
}
