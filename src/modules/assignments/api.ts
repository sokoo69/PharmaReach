import { baseApi, type ApiEnvelope } from "@/store/api";
import type { AssignInput, AssignmentDto, AssignmentHistory, EndAssignmentInput } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
/** History is tagged per person; org units also refresh (delete checks depend on assignments). */
const tags = (userId: string) => [
  { type: "Assignment" as const, id: userId },
  { type: "OrgNode" as const, id: "LIST" },
];

export const assignmentsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAssignmentHistory: build.query<AssignmentHistory, string>({
      query: (userId) => `users/${userId}/assignments`,
      transformResponse: unwrap<AssignmentHistory>,
      providesTags: (_res, _err, userId) => [{ type: "Assignment", id: userId }],
    }),
    assign: build.mutation<AssignmentDto, { userId: string; body: AssignInput }>({
      query: ({ userId, body }) => ({ url: `users/${userId}/assignments`, method: "POST", body }),
      transformResponse: unwrap<AssignmentDto>,
      invalidatesTags: (_res, _err, { userId }) => tags(userId),
    }),
    endAssignment: build.mutation<AssignmentDto, { userId: string; body: EndAssignmentInput }>({
      query: ({ userId, body }) => ({
        url: `users/${userId}/assignments/end`,
        method: "POST",
        body,
      }),
      transformResponse: unwrap<AssignmentDto>,
      invalidatesTags: (_res, _err, { userId }) => tags(userId),
    }),
  }),
});

export const { useGetAssignmentHistoryQuery, useAssignMutation, useEndAssignmentMutation } =
  assignmentsApi;
