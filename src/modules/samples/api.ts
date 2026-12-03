import { baseApi, type ApiEnvelope } from "@/store/api";
import type { FieldPerson } from "@/modules/plan-deviation/schema";
import type { DoctorSampleHistory } from "./issue";
import type {
  AllocationInput,
  AllocationRow,
  BatchDto,
  BatchInput,
  BatchUpdateInput,
  CountDecisionInput,
  CountInput,
  MpoStock,
  MyCountScreen,
  SampleAlertDto,
  SampleAlertStatus,
  SampleCountDto,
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
    getMyCount: build.query<MyCountScreen, void>({
      query: () => "samples/counts/mine",
      transformResponse: unwrap<MyCountScreen>,
      providesTags: [ALL],
    }),
    submitCount: build.mutation<SampleCountDto, CountInput>({
      query: (body) => ({ url: "samples/counts/mine", method: "POST", body }),
      transformResponse: unwrap<SampleCountDto>,
      invalidatesTags: [ALL],
    }),
    listCountsToReview: build.query<SampleCountDto[], void>({
      query: () => "samples/counts",
      transformResponse: unwrap<SampleCountDto[]>,
      providesTags: [ALL],
    }),
    decideCount: build.mutation<SampleCountDto, { id: string; body: CountDecisionInput }>({
      query: ({ id, body }) => ({ url: `samples/counts/${id}/decision`, method: "POST", body }),
      transformResponse: unwrap<SampleCountDto>,
      invalidatesTags: [ALL],
    }),
    listSampleAlerts: build.query<SampleAlertDto[], SampleAlertStatus>({
      query: (status) => ({ url: "samples/alerts", params: { status } }),
      transformResponse: unwrap<SampleAlertDto[]>,
      providesTags: [ALL],
    }),
    resolveSampleAlert: build.mutation<SampleAlertDto, { id: string; note: string }>({
      query: ({ id, note }) => ({
        url: `samples/alerts/${id}/resolve`,
        method: "POST",
        body: { note },
      }),
      transformResponse: unwrap<SampleAlertDto>,
      invalidatesTags: [ALL],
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
  useGetMyCountQuery,
  useSubmitCountMutation,
  useListCountsToReviewQuery,
  useDecideCountMutation,
  useListSampleAlertsQuery,
  useResolveSampleAlertMutation,
} = samplesApi;
