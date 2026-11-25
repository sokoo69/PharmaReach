import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type {
  CheckInInput,
  CheckOutInput,
  DailyReport,
  DcrDetail,
  DcrListItem,
  ReportInput,
  TodayVisits,
  VisitDto,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const TODAY = { type: "Dcr" as const, id: "TODAY" };
/** Visits change planned vs actual and the visit plan too. */
const AFFECTED = [
  TODAY,
  { type: "Dcr" as const, id: "LIST" },
  { type: "Doctor" as const, id: "LIST" },
];

export const dcrApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTodayVisits: build.query<TodayVisits, void>({
      query: () => "dcr/today",
      transformResponse: unwrap<TodayVisits>,
      providesTags: [TODAY],
    }),
    checkIn: build.mutation<VisitDto, CheckInInput>({
      query: (body) => ({ url: "dcr/check-in", method: "POST", body }),
      transformResponse: unwrap<VisitDto>,
      invalidatesTags: AFFECTED,
    }),
    checkOut: build.mutation<VisitDto, { id: string; body: CheckOutInput }>({
      query: ({ id, body }) => ({ url: `dcr/${id}/check-out`, method: "POST", body }),
      transformResponse: unwrap<VisitDto>,
      invalidatesTags: AFFECTED,
    }),
  }),
});

export const { useGetTodayVisitsQuery, useCheckInMutation, useCheckOutMutation } = dcrApi;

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
    saveReport: build.mutation<null, { id: string; body: ReportInput }>({
      query: ({ id, body }) => ({ url: `dcr/${id}/report`, method: "PUT", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "Dcr", id }, TODAY],
    }),
    uploadPhoto: build.mutation<{ at: string }, { id: string; photo: Blob }>({
      query: ({ id, photo }) => {
        const body = new FormData();
        body.set("photo", photo, "photo.jpg");
        return { url: `dcr/${id}/photo`, method: "POST", body };
      },
      transformResponse: unwrap<{ at: string }>,
      invalidatesTags: (_r, _e, { id }) => [{ type: "Dcr", id }],
    }),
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

export const {
  useSaveReportMutation,
  useUploadPhotoMutation,
  useListDcrsQuery,
  useGetDcrQuery,
  useGetDailyReportQuery,
} = dcrReportApi;
