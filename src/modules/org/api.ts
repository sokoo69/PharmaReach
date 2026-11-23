import { baseApi, type ApiEnvelope } from "@/store/api";
import type { OrgNodeCreateInput, OrgNodeDto, OrgNodeUpdateInput } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "OrgNode" as const, id: "LIST" };

export const orgApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listOrgNodes: build.query<OrgNodeDto[], void>({
      query: () => "org-nodes",
      transformResponse: unwrap<OrgNodeDto[]>,
      providesTags: [LIST],
    }),
    createOrgNode: build.mutation<OrgNodeDto, OrgNodeCreateInput>({
      query: (body) => ({ url: "org-nodes", method: "POST", body }),
      transformResponse: unwrap<OrgNodeDto>,
      invalidatesTags: [LIST],
    }),
    updateOrgNode: build.mutation<OrgNodeDto, { id: string; body: OrgNodeUpdateInput }>({
      query: ({ id, body }) => ({ url: `org-nodes/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<OrgNodeDto>,
      invalidatesTags: [LIST],
    }),
    deleteOrgNode: build.mutation<null, string>({
      query: (id) => ({ url: `org-nodes/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST],
    }),
  }),
});

export const {
  useListOrgNodesQuery,
  useCreateOrgNodeMutation,
  useUpdateOrgNodeMutation,
  useDeleteOrgNodeMutation,
} = orgApi;
