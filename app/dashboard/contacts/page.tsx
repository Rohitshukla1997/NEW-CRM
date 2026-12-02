"use client";

import { Suspense, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";
import type { CrmLead } from "@/lib/crm-data";

export default function ContactsPage() {
  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-contacts-table",
    initialPageSize: 10,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["crm-contacts", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        sort: apiParams.sort ?? "createdAt",
        order: apiParams.order ?? "desc",
      });
      const res = await fetch(`/api/v1/crm/leads?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load contacts");
      const json = (await res.json()) as {
        data: CrmLead[];
        meta: { totalCount: number };
      };
      return { rows: json.data, totalCount: json.meta.totalCount };
    },
  });

  const columns = useMemo<ColumnDef<CrmLead>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Name" />
        ),
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-slate-900">
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "company",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Company" />
        ),
      },
      {
        accessorKey: "email",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Email" />
        ),
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">
            {row.original.phone}
          </span>
        ),
      },
      {
        accessorKey: "source",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Source" />
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Contacts Directory
        </h1>
        <p className="text-sm text-slate-500">
          Searchable directory of decision makers and account contacts.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="p-4 text-sm text-slate-500">Loading contacts...</div>
        }
      >
        <DataTable
          columns={columns}
          data={data?.rows ?? []}
          totalCount={data?.totalCount ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search contacts..."
          isLoading={isLoading}
          ariaLabel="Contacts directory table"
        />
      </Suspense>
    </div>
  );
}
