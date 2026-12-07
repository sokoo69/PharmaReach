import { baseApi, type ApiEnvelope } from "@/store/api";
import type { DailyAttendance, MonthlyAttendance } from "./schema";

export const attendanceApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getDailyAttendance: build.query<DailyAttendance, string>({
      query: (day) => ({ url: "attendance/daily", params: { day } }),
      transformResponse: (res: ApiEnvelope<DailyAttendance>) => res.data,
      providesTags: ["Attendance"],
    }),
    getMonthlyAttendance: build.query<MonthlyAttendance, { month: string; userId?: string }>({
      query: (params) => ({ url: "attendance/monthly", params }),
      transformResponse: (res: ApiEnvelope<MonthlyAttendance>) => res.data,
      providesTags: ["Attendance"],
    }),
  }),
});

export const { useGetDailyAttendanceQuery, useGetMonthlyAttendanceQuery } = attendanceApi;
