import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { DistributorDto, DistributorInput, DistributorStatus, PortalUsersDto } from "./schema";

export type DistributorListArgs = {
  page: number;
  pageSize: number;
  q?: string;
  depotId?: string;
  status?: DistributorStatus;
};

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Distributor" as const, id: "LIST" };
const clean = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

export const distributorsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDistributors: build.query<{ items: DistributorDto[]; meta: ApiMeta }, DistributorListArgs>({
      query: (args) => ({ url: "distributors", params: clean(args) }),
      transformResponse: (res: ApiEnvelope<DistributorDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    createDistributor: build.mutation<DistributorDto, DistributorInput>({
      query: (body) => ({ url: "distributors", method: "POST", body }),
      transformResponse: unwrap<DistributorDto>,
      invalidatesTags: [LIST, { type: "Depot", id: "LIST" }],
    }),
    updateDistributor: build.mutation<DistributorDto, { id: string; body: DistributorInput }>({
      query: ({ id, body }) => ({ url: `distributors/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<DistributorDto>,
      invalidatesTags: [LIST, { type: "Depot", id: "LIST" }],
    }),
    deleteDistributor: build.mutation<null, string>({
      query: (id) => ({ url: `distributors/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST, { type: "Depot", id: "LIST" }],
    }),
    portalUsers: build.query<PortalUsersDto, string>({
      query: (id) => `distributors/${id}/users`,
      transformResponse: unwrap<PortalUsersDto>,
      providesTags: [{ type: "Distributor", id: "USERS" }],
    }),
    linkPortalUser: build.mutation<PortalUsersDto, { id: string; userId: string }>({
      query: ({ id, userId }) => ({
        url: `distributors/${id}/users`,
        method: "POST",
        body: { userId },
      }),
      transformResponse: unwrap<PortalUsersDto>,
      invalidatesTags: [{ type: "Distributor", id: "USERS" }],
    }),
    unlinkPortalUser: build.mutation<PortalUsersDto, string>({
      query: (linkId) => ({ url: `distributors/users/${linkId}/end`, method: "POST" }),
      transformResponse: unwrap<PortalUsersDto>,
      invalidatesTags: [{ type: "Distributor", id: "USERS" }],
    }),
  }),
});

export const {
  useListDistributorsQuery,
  useCreateDistributorMutation,
  useUpdateDistributorMutation,
  useDeleteDistributorMutation,
  usePortalUsersQuery,
  useLinkPortalUserMutation,
  useUnlinkPortalUserMutation,
} = distributorsApi;
