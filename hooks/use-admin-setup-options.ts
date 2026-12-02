import { useInfiniteQuery } from "@tanstack/react-query";

export interface InfiniteDirectorItem {
  _id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  department: string;
}

export interface InfiniteOrgUnitItem {
  _id: string;
  organizationName?: string;
  name: string;
}

export interface InfiniteDepartmentItem {
  _id: string;
  code: string;
  name: string;
}

interface PaginatedOptionsResponse<T> {
  data: T[];
  pagination: {
    page: number;
    totalPages: number;
    total: number;
  };
}

async function fetchAdminSetupOptions<T>(
  optionType: "directors" | "orgUnits" | "departments",
  params: {
    search?: string;
    page: number;
    limit?: number;
    scope?: "organization" | "department";
    organizationName?: string;
  }
): Promise<PaginatedOptionsResponse<T>> {
  const qs = new URLSearchParams({
    optionType,
    optionPage: String(params.page),
    optionLimit: String(params.limit ?? 10),
    optionSearch: params.search ?? "",
  });
  if (params.scope) {
    qs.set("scope", params.scope);
  }
  if (params.organizationName) {
    qs.set("organizationName", params.organizationName);
  }
  const res = await fetch(`/api/v1/admin/setup?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to load ${optionType}`);
  }
  return (await res.json()) as PaginatedOptionsResponse<T>;
}

export function useInfiniteDirectors(
  params?: { search?: string; limit?: number },
  options?: { enabled?: boolean }
) {
  return useInfiniteQuery({
    queryKey: ["admin-setup-directors", "infinite", params],
    queryFn: ({ pageParam = 1 }) =>
      fetchAdminSetupOptions<InfiniteDirectorItem>("directors", {
        ...params,
        page: pageParam as number,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      if (!lastPage.pagination) return undefined;
      const { page, totalPages } = lastPage.pagination;
      return page < totalPages ? page + 1 : undefined;
    },
    ...options,
  });
}

export function useInfiniteOrgUnits(
  params?: {
    search?: string;
    limit?: number;
    scope?: "organization" | "department";
    organizationName?: string;
  },
  options?: { enabled?: boolean }
) {
  return useInfiniteQuery({
    queryKey: ["admin-setup-org-units", "infinite", params],
    queryFn: ({ pageParam = 1 }) =>
      fetchAdminSetupOptions<InfiniteOrgUnitItem>("orgUnits", {
        ...params,
        page: pageParam as number,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      if (!lastPage.pagination) return undefined;
      const { page, totalPages } = lastPage.pagination;
      return page < totalPages ? page + 1 : undefined;
    },
    ...options,
  });
}

export function useInfiniteDepartments(
  params?: { search?: string; limit?: number },
  options?: { enabled?: boolean }
) {
  return useInfiniteQuery({
    queryKey: ["admin-setup-departments", "infinite", params],
    queryFn: ({ pageParam = 1 }) =>
      fetchAdminSetupOptions<InfiniteDepartmentItem>("departments", {
        ...params,
        page: pageParam as number,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      if (!lastPage.pagination) return undefined;
      const { page, totalPages } = lastPage.pagination;
      return page < totalPages ? page + 1 : undefined;
    },
    ...options,
  });
}
