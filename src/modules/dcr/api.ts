import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { DailyReport, DcrDetail, DcrListItem, TodayVisits } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const TODAY = { type: "Dcr" as const, id: "TODAY" };

export const dcrApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTodayVisits: build.query<TodayVisits, void>({
      query: () => "dcr/today",
      transformResponse: unwrap<TodayVisits>,
      providesTags: [TODAY],
    }),
  }),
});

export const { useGetTodayVisitsQuery } = dcrApi;

// ---- Report, photo, list, detail, daily ----

export type DcrListArgs = {
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
  userId?: string;
  kind?: "DOCTOR" | "PHARMACY";
  valid?: "true" | "false";
  planned?: "true" | "false";
  q?: string;
};

/** Query params without empty values (also used for the CSV link). */
export const dcrParams = (args: Omit<DcrListArgs, "page" | "pageSize">) =>
  Object.fromEntries(Object.entries(args).filter(([, v]) => v)) as Record<string, string>;

export const dcrReportApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDcrs: build.query<{ items: DcrListItem[]; meta: ApiMeta }, DcrListArgs>({
      query: ({ page, pageSize, ...filters }) => ({
        url: "dcr",
        params: { page, pageSize, ...dcrParams(filters) },
      }),
      transformResponse: (res: ApiEnvelope<DcrListItem[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [{ type: "Dcr", id: "LIST" }],
    }),
    getDcr: build.query<DcrDetail, string>({
      query: (id) => `dcr/${id}`,
      transformResponse: unwrap<DcrDetail>,
      providesTags: (_r, _e, id) => [{ type: "Dcr", id }],
    }),
    getDailyReport: build.query<DailyReport, { userId: string; date: string }>({
      query: (params) => ({ url: "dcr/daily", params }),
      transformResponse: unwrap<DailyReport>,
      providesTags: [{ type: "Dcr", id: "LIST" }],
    }),
  }),
});

export const { useListDcrsQuery, useGetDcrQuery, useGetDailyReportQuery } = dcrReportApi;
