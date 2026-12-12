import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type {
  BillingOverview,
  CheckoutInput,
  CheckoutResult,
  InvoiceDto,
  PaymentResult,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const billingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    billingOverview: build.query<BillingOverview, void>({
      query: () => "billing",
      transformResponse: unwrap<BillingOverview>,
      providesTags: ["Billing"],
    }),
    listInvoices: build.query<
      { items: InvoiceDto[]; meta: ApiMeta },
      { page: number; pageSize: number }
    >({
      query: (params) => ({ url: "billing/invoices", params }),
      transformResponse: (res: ApiEnvelope<InvoiceDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: ["Billing"],
    }),
    startCheckout: build.mutation<CheckoutResult, CheckoutInput>({
      query: (body) => ({ url: "billing/checkout", method: "POST", body }),
      transformResponse: unwrap<CheckoutResult>,
      invalidatesTags: ["Billing"],
    }),
    confirmPayment: build.mutation<PaymentResult, string>({
      query: (reference) => ({
        url: `billing/payments/${encodeURIComponent(reference)}/confirm`,
        method: "POST",
      }),
      transformResponse: unwrap<PaymentResult>,
      invalidatesTags: ["Billing"],
    }),
    setStubOutcome: build.mutation<null, { reference: string; paid: boolean }>({
      query: (body) => ({ url: "billing/stub", method: "POST", body }),
      transformResponse: unwrap<null>,
    }),
  }),
});

export const {
  useBillingOverviewQuery,
  useListInvoicesQuery,
  useStartCheckoutMutation,
  useConfirmPaymentMutation,
  useSetStubOutcomeMutation,
} = billingApi;
