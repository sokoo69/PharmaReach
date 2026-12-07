import { baseApi, type ApiEnvelope } from "@/store/api";
import type { OutstandingRow, PaymentDto, PaymentInput, StatementDto } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const duesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listOutstanding: build.query<
      { items: OutstandingRow[]; total: number; totalDue: string },
      { page: number; pageSize: number; filter: "due" | "over" | "all"; q?: string }
    >({
      query: (params) => ({ url: "dues", params }),
      transformResponse: (res: ApiEnvelope<OutstandingRow[]>) => ({
        items: res.data,
        total: res.meta?.total ?? 0,
        totalDue: res.meta?.totalDue ?? "0.00",
      }),
      providesTags: ["Due"],
    }),
    getStatement: build.query<StatementDto, string>({
      query: (pharmacyId) => `dues/${pharmacyId}`,
      transformResponse: unwrap<StatementDto>,
      providesTags: ["Due"],
    }),
    recordPayment: build.mutation<PaymentDto, PaymentInput>({
      query: (body) => ({ url: "payments", method: "POST", body }),
      transformResponse: unwrap<PaymentDto>,
      invalidatesTags: ["Due", "Pharmacy"],
    }),
  }),
});

export const { useListOutstandingQuery, useGetStatementQuery, useRecordPaymentMutation } = duesApi;
