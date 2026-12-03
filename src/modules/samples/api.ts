import { baseApi, type ApiEnvelope } from "@/store/api";
import type { FieldPerson } from "@/modules/plan-deviation/schema";
import type { DoctorSampleHistory } from "./issue";
import type {
  AllocationInput,
  AllocationRow,
  BatchDto,
  BatchInput,
  BatchUpdateInput,
  MpoStock,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const ALL = { type: "Sample" as const, id: "ALL" };

export type SampleOptions = {
  products: { id: string; code: string; name: string }[];
  people: FieldPerson[];
};

export const samplesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listBatches: build.query<BatchDto[], void>({
      query: () => "samples/batches",
      transformResponse: unwrap<BatchDto[]>,
      providesTags: [ALL],
    }),
    createBatch: build.mutation<BatchDto, BatchInput>({
      query: (body) => ({ url: "samples/batches", method: "POST", body }),
      transformResponse: unwrap<BatchDto>,
      invalidatesTags: [ALL],
    }),
    updateBatch: build.mutation<BatchDto, { id: string; body: BatchUpdateInput }>({
      query: ({ id, body }) => ({ url: `samples/batches/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<BatchDto>,
      invalidatesTags: [ALL],
    }),
    listAllocations: build.query<AllocationRow[], { month: string; mpoId?: string }>({
      query: (params) => ({ url: "samples/allocations", params }),
      transformResponse: unwrap<AllocationRow[]>,
      providesTags: [ALL],
    }),
    allocate: build.mutation<AllocationRow, AllocationInput>({
      query: (body) => ({ url: "samples/allocations", method: "POST", body }),
      transformResponse: unwrap<AllocationRow>,
      invalidatesTags: [ALL],
    }),
    getStock: build.query<MpoStock, string | void>({
      query: (userId) => ({ url: "samples/stock", params: userId ? { userId } : {} }),
      transformResponse: unwrap<MpoStock>,
      providesTags: [ALL],
    }),
    getDoctorSamples: build.query<DoctorSampleHistory, string>({
      query: (doctorId) => `doctors/${doctorId}/samples`,
      transformResponse: unwrap<DoctorSampleHistory>,
      providesTags: [ALL],
    }),
    getSampleOptions: build.query<SampleOptions, void>({
      query: () => "samples/options",
      transformResponse: unwrap<SampleOptions>,
    }),
  }),
});

export const {
  useListBatchesQuery,
  useCreateBatchMutation,
  useUpdateBatchMutation,
  useListAllocationsQuery,
  useAllocateMutation,
  useGetStockQuery,
  useGetSampleOptionsQuery,
  useGetDoctorSamplesQuery,
} = samplesApi;
