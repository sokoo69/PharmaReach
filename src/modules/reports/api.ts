import { baseApi, type ApiEnvelope } from "@/store/api";
import type { ReportKey, ReportResult } from "./schema";

export type ReportArgs = { key: ReportKey; from: string; to: string; node?: string };

export const reportsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getReport: build.query<ReportResult, ReportArgs>({
      query: ({ key, ...params }) => ({
        url: `reports/${key}`,
        params: Object.fromEntries(Object.entries(params).filter(([, v]) => v)),
      }),
      transformResponse: (res: ApiEnvelope<ReportResult>) => res.data,
    }),
  }),
});

export const { useGetReportQuery } = reportsApi;
