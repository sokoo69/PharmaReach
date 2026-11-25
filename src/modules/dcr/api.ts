import { baseApi, type ApiEnvelope } from "@/store/api";
import type { CheckInInput, CheckOutInput, TodayVisits, VisitDto } from "./schema";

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
