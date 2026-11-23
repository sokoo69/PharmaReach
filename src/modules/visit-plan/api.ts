import { baseApi, type ApiEnvelope } from "@/store/api";
import type { OccasionDto, VisitPlan } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const visitPlanApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMyVisitPlan: build.query<VisitPlan, void>({
      query: () => "me/visit-plan",
      transformResponse: unwrap<VisitPlan>,
      providesTags: [{ type: "Doctor", id: "LIST" }, "Settings"],
    }),
    getMyOccasions: build.query<OccasionDto[], void>({
      query: () => "me/occasions",
      transformResponse: unwrap<OccasionDto[]>,
      providesTags: [{ type: "Doctor", id: "LIST" }],
    }),
  }),
});

export const { useGetMyVisitPlanQuery, useGetMyOccasionsQuery } = visitPlanApi;
