import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  PlanAdminDto,
  PlanCreateInput,
  PlanInput,
  RevenueSummary,
  SystemHealth,
  TenantPlanInput,
  TenantUsage,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const platformApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listPlans: build.query<PlanAdminDto[], void>({
      query: () => "super/plans",
      transformResponse: unwrap<PlanAdminDto[]>,
      providesTags: ["Plan"],
    }),
    savePlan: build.mutation<PlanAdminDto, { id: string; body: PlanInput } | PlanCreateInput>({
      query: (arg) =>
        "id" in arg
          ? { url: `super/plans/${arg.id}`, method: "PUT", body: arg.body }
          : { url: "super/plans", method: "POST", body: arg },
      transformResponse: unwrap<PlanAdminDto>,
      invalidatesTags: ["Plan", "Tenant"],
    }),
    tenantUsage: build.query<TenantUsage, string>({
      query: (id) => `super/tenants/${id}`,
      transformResponse: unwrap<TenantUsage>,
      providesTags: ["Tenant"],
    }),
    setTenantPlan: build.mutation<TenantUsage, { id: string; body: TenantPlanInput }>({
      query: ({ id, body }) => ({ url: `super/tenants/${id}/plan`, method: "PUT", body }),
      transformResponse: unwrap<TenantUsage>,
      invalidatesTags: ["Tenant", { type: "Tenant", id: "LIST" }, "Plan"],
    }),
    revenueSummary: build.query<RevenueSummary, void>({
      query: () => "super/revenue",
      transformResponse: unwrap<RevenueSummary>,
      providesTags: ["Plan"],
    }),
    markRefunded: build.mutation<null, { id: string; note: string }>({
      query: ({ id, note }) => ({ url: `super/refunds/${id}`, method: "POST", body: { note } }),
      transformResponse: unwrap<null>,
      invalidatesTags: ["Plan"],
    }),
    systemHealth: build.query<SystemHealth, void>({
      query: () => "super/health",
      transformResponse: unwrap<SystemHealth>,
    }),
  }),
});

export const {
  useListPlansQuery,
  useSavePlanMutation,
  useTenantUsageQuery,
  useSetTenantPlanMutation,
  useRevenueSummaryQuery,
  useMarkRefundedMutation,
  useSystemHealthQuery,
} = platformApi;
