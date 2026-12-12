import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  PortalDueRow,
  PortalOrderDto,
  PortalStatus,
  PortalStockRow,
  PortalSummary,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
type Paging = { page?: number; pageSize?: number; q?: string };

/** Portal data hangs on the distributor's orders: one tag refreshes all of it. */
export const portalApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    portalSummary: build.query<PortalSummary, void>({
      query: () => "portal/summary",
      transformResponse: unwrap<PortalSummary>,
      providesTags: ["Order"],
    }),
    portalOrders: build.query<
      { items: PortalOrderDto[]; total: number },
      Paging & { status?: PortalStatus }
    >({
      query: (params) => ({ url: "portal/orders", params }),
      transformResponse: (res: ApiEnvelope<PortalOrderDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: ["Order"],
    }),
    confirmPortalDelivery: build.mutation<
      PortalOrderDto,
      { id: string; receivedBy: string; note?: string }
    >({
      query: ({ id, ...body }) => ({ url: `portal/orders/${id}/deliver`, method: "POST", body }),
      transformResponse: unwrap<PortalOrderDto>,
      invalidatesTags: ["Order"],
    }),
    portalStock: build.query<PortalStockRow[], void>({
      query: () => "portal/stock",
      transformResponse: unwrap<PortalStockRow[]>,
      providesTags: ["Order"],
    }),
    portalDues: build.query<
      { items: PortalDueRow[]; total: number; totalDue: string },
      Paging & { filter?: "due" | "all" }
    >({
      query: (params) => ({ url: "portal/dues", params }),
      transformResponse: (res: ApiEnvelope<PortalDueRow[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
        totalDue: res.meta?.totalDue ?? "0.00",
      }),
      providesTags: ["Order"],
    }),
  }),
});

export const {
  usePortalSummaryQuery,
  usePortalOrdersQuery,
  useConfirmPortalDeliveryMutation,
  usePortalStockQuery,
  usePortalDuesQuery,
} = portalApi;
