import { baseApi, type ApiEnvelope } from "@/store/api";
import type { DepotAssignInput, DepotDto, DepotInput, DepotOptions } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Depot" as const, id: "LIST" };

export const depotsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDepots: build.query<DepotDto[], { q?: string }>({
      query: (params) => ({ url: "depots", params: params.q ? params : {} }),
      transformResponse: unwrap<DepotDto[]>,
      providesTags: [LIST],
    }),
    getDepotOptions: build.query<DepotOptions, void>({
      query: () => "depots/options",
      transformResponse: unwrap<DepotOptions>,
      providesTags: [{ type: "Depot", id: "OPTIONS" }],
    }),
    setDepotCoverage: build.mutation<DepotDto, { id: string; nodeIds: string[] }>({
      query: ({ id, nodeIds }) => ({
        url: `depots/${id}/coverage`,
        method: "PUT",
        body: { nodeIds },
      }),
      transformResponse: unwrap<DepotDto>,
      invalidatesTags: [LIST, { type: "Depot", id: "OPTIONS" }],
    }),
    createDepot: build.mutation<DepotDto, DepotInput>({
      query: (body) => ({ url: "depots", method: "POST", body }),
      transformResponse: unwrap<DepotDto>,
      invalidatesTags: [LIST, { type: "Inventory", id: "OPTIONS" }],
    }),
    updateDepot: build.mutation<DepotDto, { id: string; body: DepotInput }>({
      query: ({ id, body }) => ({ url: `depots/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<DepotDto>,
      invalidatesTags: [LIST, { type: "Inventory", id: "OPTIONS" }],
    }),
    deleteDepot: build.mutation<null, string>({
      query: (id) => ({ url: `depots/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST, { type: "Inventory", id: "OPTIONS" }],
    }),
    assignToDepot: build.mutation<DepotDto, { id: string; body: DepotAssignInput }>({
      query: ({ id, body }) => ({ url: `depots/${id}/assignments`, method: "POST", body }),
      transformResponse: unwrap<DepotDto>,
      invalidatesTags: [LIST],
    }),
    endDepotAssignment: build.mutation<null, string>({
      query: (id) => ({ url: `depots/assignments/${id}/end`, method: "POST" }),
      invalidatesTags: [LIST],
    }),
  }),
});

export const {
  useListDepotsQuery,
  useGetDepotOptionsQuery,
  useSetDepotCoverageMutation,
  useCreateDepotMutation,
  useUpdateDepotMutation,
  useDeleteDepotMutation,
  useAssignToDepotMutation,
  useEndDepotAssignmentMutation,
} = depotsApi;
