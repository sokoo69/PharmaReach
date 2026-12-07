import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  SaleDto,
  TargetCreateInput,
  TargetDto,
  TargetOptions,
  TargetType,
  TargetUpdateInput,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export type TargetListArgs = {
  year: number;
  type: TargetType;
  month?: number;
  territoryId?: string;
  productId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

export type SalesListArgs = {
  month?: string;
  territoryId?: string;
  distributorId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

export const targetsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listTargets: build.query<{ items: TargetDto[]; total: number }, TargetListArgs>({
      query: (params) => ({ url: "targets", params }),
      transformResponse: (res: ApiEnvelope<TargetDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: ["Target"],
    }),
    getTargetOptions: build.query<TargetOptions, void>({
      query: () => "targets/options",
      transformResponse: unwrap<TargetOptions>,
    }),
    createTarget: build.mutation<TargetDto, TargetCreateInput>({
      query: (body) => ({ url: "targets", method: "POST", body }),
      transformResponse: unwrap<TargetDto>,
      invalidatesTags: ["Target"],
    }),
    updateTarget: build.mutation<TargetDto, TargetUpdateInput & { id: string }>({
      query: ({ id, ...body }) => ({ url: `targets/${id}`, method: "PUT", body }),
      transformResponse: unwrap<TargetDto>,
      invalidatesTags: ["Target"],
    }),
    deleteTarget: build.mutation<{ id: string }, string>({
      query: (id) => ({ url: `targets/${id}`, method: "DELETE" }),
      transformResponse: unwrap<{ id: string }>,
      invalidatesTags: ["Target"],
    }),
    listPrimarySales: build.query<
      { items: SaleDto[]; total: number; totalValue: string },
      SalesListArgs
    >({
      query: (params) => ({ url: "sales/primary", params }),
      transformResponse: (res: ApiEnvelope<SaleDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
        totalValue: res.meta?.totalValue ?? "0.00",
      }),
      providesTags: ["Sales"],
    }),
  }),
});

export const {
  useListTargetsQuery,
  useGetTargetOptionsQuery,
  useCreateTargetMutation,
  useUpdateTargetMutation,
  useDeleteTargetMutation,
  useListPrimarySalesQuery,
} = targetsApi;
