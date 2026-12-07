import { baseApi, type ApiEnvelope } from "@/store/api";
import type { LeaveDto, LeaveInput, LeaveStatus } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
/** A leave change also changes attendance (ON_LEAVE days). */
const changed = ["Leave", "Attendance"] as const;

export const leaveApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listLeaves: build.query<
      { items: LeaveDto[]; total: number },
      { page?: number; pageSize?: number; status?: LeaveStatus; mine?: boolean; q?: string }
    >({
      query: ({ mine, ...params }) => ({
        url: "leave",
        params: { ...params, ...(mine && { mine: "true" }) },
      }),
      transformResponse: (res: ApiEnvelope<LeaveDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: ["Leave"],
    }),
    createLeave: build.mutation<LeaveDto, LeaveInput>({
      query: (body) => ({ url: "leave", method: "POST", body }),
      transformResponse: unwrap<LeaveDto>,
      invalidatesTags: [...changed],
    }),
    decideLeave: build.mutation<
      LeaveDto,
      { id: string; decision: "APPROVE" | "REJECT"; note?: string }
    >({
      query: ({ id, ...body }) => ({ url: `leave/${id}/decision`, method: "POST", body }),
      transformResponse: unwrap<LeaveDto>,
      invalidatesTags: [...changed],
    }),
    cancelLeave: build.mutation<LeaveDto, string>({
      query: (id) => ({ url: `leave/${id}/cancel`, method: "POST" }),
      transformResponse: unwrap<LeaveDto>,
      invalidatesTags: [...changed],
    }),
  }),
});

export const {
  useListLeavesQuery,
  useCreateLeaveMutation,
  useDecideLeaveMutation,
  useCancelLeaveMutation,
} = leaveApi;
