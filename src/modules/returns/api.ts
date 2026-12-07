import { baseApi, type ApiEnvelope } from "@/store/api";
import type { ReturnDto, ReturnInput, ReturnStatus } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Return" as const, id: "LIST" };
/** A decision changes the claim, the depot's stock and the pharmacy's due. */
const decided = (id: string) => [
  LIST,
  { type: "Return" as const, id },
  "Inventory" as const,
  "Pharmacy" as const,
  "Due" as const,
];

export const returnsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listReturns: build.query<
      { items: ReturnDto[]; total: number },
      { page?: number; pageSize?: number; status?: ReturnStatus; q?: string }
    >({
      query: (params) => ({ url: "returns", params }),
      transformResponse: (res: ApiEnvelope<ReturnDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: [LIST],
    }),
    getReturn: build.query<ReturnDto, string>({
      query: (id) => `returns/${id}`,
      transformResponse: unwrap<ReturnDto>,
      providesTags: (_r, _e, id) => [{ type: "Return", id }],
    }),
    createReturn: build.mutation<ReturnDto, ReturnInput>({
      query: (body) => ({ url: "returns", method: "POST", body }),
      transformResponse: unwrap<ReturnDto>,
      invalidatesTags: [LIST],
    }),
    approveReturn: build.mutation<ReturnDto, { id: string; note?: string }>({
      query: ({ id, ...body }) => ({ url: `returns/${id}/approve`, method: "POST", body }),
      transformResponse: unwrap<ReturnDto>,
      invalidatesTags: (_r, _e, { id }) => decided(id),
    }),
    rejectReturn: build.mutation<ReturnDto, { id: string; reason: string }>({
      query: ({ id, ...body }) => ({ url: `returns/${id}/reject`, method: "POST", body }),
      transformResponse: unwrap<ReturnDto>,
      invalidatesTags: (_r, _e, { id }) => decided(id),
    }),
  }),
});

export const {
  useListReturnsQuery,
  useGetReturnQuery,
  useCreateReturnMutation,
  useApproveReturnMutation,
  useRejectReturnMutation,
} = returnsApi;
