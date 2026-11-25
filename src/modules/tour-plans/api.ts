import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  ApprovalQueueItem,
  DecisionInput,
  PlanItem,
  PlanningOptions,
  ReviewPlanDto,
  TourPlanDto,
  TourPlanSummary,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "TourPlan" as const, id: "LIST" };
const mine = (month: string) => ({ type: "TourPlan" as const, id: `my-${month}` });
const APPROVALS = { type: "TourPlan" as const, id: "APPROVALS" };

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
    withdrawMyPlan: build.mutation<TourPlanDto, string>({
      query: (month) => ({ url: `tour-plans/my/${month}/withdraw`, method: "POST" }),
      transformResponse: unwrap<TourPlanDto>,
      invalidatesTags: (_res, _err, month) => [mine(month), LIST],
    }),
    listApprovals: build.query<ApprovalQueueItem[], void>({
      query: () => "tour-plans/approvals",
      transformResponse: unwrap<ApprovalQueueItem[]>,
      providesTags: [APPROVALS],
    }),
    getPlanForReview: build.query<ReviewPlanDto, string>({
      query: (id) => `tour-plans/${id}`,
      transformResponse: unwrap<ReviewPlanDto>,
      providesTags: (_res, _err, id) => [{ type: "TourPlan", id }],
    }),
    decidePlan: build.mutation<ReviewPlanDto, { id: string; body: DecisionInput }>({
      query: ({ id, body }) => ({ url: `tour-plans/${id}/decision`, method: "POST", body }),
      transformResponse: unwrap<ReviewPlanDto>,
      invalidatesTags: (_res, _err, { id }) => [{ type: "TourPlan", id }, APPROVALS],
    }),
  }),
});

export const {
  useListMyPlansQuery,
  useGetPlanningOptionsQuery,
  useGetMyPlanQuery,
  useSaveMyPlanMutation,
  useSubmitMyPlanMutation,
  useWithdrawMyPlanMutation,
  useListApprovalsQuery,
  useGetPlanForReviewQuery,
  useDecidePlanMutation,
} = tourPlansApi;
