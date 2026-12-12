import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { RiskLevel, RiskReviewInput, RiskStatus, VisitRiskDto } from "./schema";

export type RiskListArgs = {
  page?: number;
  pageSize?: number;
  status?: RiskStatus;
  level?: RiskLevel;
  userId?: string;
  from?: string;
  to?: string;
  dcrId?: string;
};

export const visitRiskApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listVisitRisks: build.query<{ items: VisitRiskDto[]; meta: ApiMeta }, RiskListArgs>({
      query: (args) => ({
        url: "visit-risks",
        params: Object.fromEntries(Object.entries(args).filter(([, v]) => v)),
      }),
      transformResponse: (res: ApiEnvelope<VisitRiskDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [{ type: "Dcr", id: "RISK" }],
    }),
    // The decision changes the visit's validity: every visit list and page reloads.
    reviewVisit: build.mutation<VisitRiskDto, { id: string; body: RiskReviewInput }>({
      query: ({ id, body }) => ({ url: `visit-risks/${id}/review`, method: "POST", body }),
      transformResponse: (res: ApiEnvelope<VisitRiskDto>) => res.data,
      invalidatesTags: (_r, error) => (error && error.status !== 409 ? [] : ["Dcr"]),
    }),
  }),
});

export const { useListVisitRisksQuery, useReviewVisitMutation } = visitRiskApi;
