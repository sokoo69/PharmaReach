import { baseApi, type ApiEnvelope } from "@/store/api";
import type { PlanItem, PlanningOptions, TourPlanDto, TourPlanSummary } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "TourPlan" as const, id: "LIST" };
const mine = (month: string) => ({ type: "TourPlan" as const, id: `my-${month}` });

export const tourPlansApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listMyPlans: build.query<TourPlanSummary[], void>({
      query: () => "tour-plans",
      transformResponse: unwrap<TourPlanSummary[]>,
      providesTags: [LIST],
    }),
    getPlanningOptions: build.query<PlanningOptions, void>({
      query: () => "tour-plans/options",
      transformResponse: unwrap<PlanningOptions>,
      providesTags: [{ type: "Doctor", id: "LIST" }, { type: "Pharmacy", id: "LIST" }, "Settings"],
    }),
    getMyPlan: build.query<TourPlanDto, string>({
      query: (month) => `tour-plans/my/${month}`,
      transformResponse: unwrap<TourPlanDto>,
      providesTags: (_res, _err, month) => [mine(month)],
    }),
    saveMyPlan: build.mutation<TourPlanDto, { month: string; items: PlanItem[] }>({
      query: ({ month, items }) => ({
        url: `tour-plans/my/${month}`,
        method: "PUT",
        body: { items },
      }),
      transformResponse: unwrap<TourPlanDto>,
      invalidatesTags: (_res, _err, { month }) => [mine(month), LIST],
    }),
    submitMyPlan: build.mutation<TourPlanDto, string>({
      query: (month) => ({ url: `tour-plans/my/${month}/submit`, method: "POST" }),
      transformResponse: unwrap<TourPlanDto>,
      invalidatesTags: (_res, _err, month) => [mine(month), LIST],
    }),
  }),
});

export const {
  useListMyPlansQuery,
  useGetPlanningOptionsQuery,
  useGetMyPlanQuery,
  useSaveMyPlanMutation,
  useSubmitMyPlanMutation,
} = tourPlansApi;
