import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { TenantCreated, TenantCreateInput, TenantDto, TenantStatus } from "./schema";

export type TenantListArgs = { page: number; pageSize: number; q?: string; status?: TenantStatus };

export const tenantsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listTenants: build.query<{ items: TenantDto[]; meta: ApiMeta }, TenantListArgs>({
      query: ({ page, pageSize, q, status }) => ({
        url: "super/tenants",
        params: { page, pageSize, ...(q && { q }), ...(status && { status }) },
      }),
      transformResponse: (res: ApiEnvelope<TenantDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [{ type: "Tenant", id: "LIST" }],
    }),
    createTenant: build.mutation<TenantCreated, TenantCreateInput>({
      query: (body) => ({ url: "super/tenants", method: "POST", body }),
      transformResponse: (res: ApiEnvelope<TenantCreated>) => res.data,
      invalidatesTags: [{ type: "Tenant", id: "LIST" }],
    }),
    setTenantStatus: build.mutation<TenantDto, { id: string; status: TenantStatus }>({
      query: ({ id, status }) => ({
        url: `super/tenants/${id}/status`,
        method: "PATCH",
        body: { status },
      }),
      transformResponse: (res: ApiEnvelope<TenantDto>) => res.data,
      invalidatesTags: [{ type: "Tenant", id: "LIST" }],
    }),
  }),
});

export const { useListTenantsQuery, useCreateTenantMutation, useSetTenantStatusMutation } =
  tenantsApi;
