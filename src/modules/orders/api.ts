import { baseApi, type ApiEnvelope } from "@/store/api";
import type { DispatchPreview, OrderDetailDto, OrderDto, OrderStatus } from "./schema";

type Page<T> = { items: T[]; total: number };
const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Order" as const, id: "LIST" };
/** A step changes the order, its list, the depot's stock and the pharmacy's due. */
const changed = (id: string) => [
  LIST,
  { type: "Order" as const, id },
  "Inventory" as const,
  "Pharmacy" as const,
];

export const ordersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listOrders: build.query<
      Page<OrderDto>,
      {
        page?: number;
        pageSize?: number;
        status?: OrderStatus;
        mine?: boolean;
        q?: string;
        pharmacyId?: string;
      }
    >({
      query: ({ mine, ...params }) => ({
        url: "orders",
        params: { ...params, ...(mine && { mine: "true" }) },
      }),
      transformResponse: (res: ApiEnvelope<OrderDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: [LIST],
    }),
    getOrder: build.query<OrderDetailDto, string>({
      query: (id) => `orders/${id}`,
      transformResponse: unwrap<OrderDetailDto>,
      providesTags: (_r, _e, id) => [{ type: "Order", id }],
    }),
    previewDispatch: build.query<DispatchPreview, string>({
      query: (id) => `orders/${id}/dispatch-preview`,
      transformResponse: unwrap<DispatchPreview>,
      providesTags: (_r, _e, id) => [{ type: "Order", id }, "Inventory"],
    }),
    approveOrder: build.mutation<
      OrderDetailDto,
      { id: string; note?: string; overrideCredit?: boolean }
    >({
      query: ({ id, ...body }) => ({ url: `orders/${id}/approve`, method: "POST", body }),
      transformResponse: unwrap<OrderDetailDto>,
      invalidatesTags: (_r, _e, { id }) => changed(id),
    }),
    rejectOrder: build.mutation<OrderDetailDto, { id: string; reason: string }>({
      query: ({ id, ...body }) => ({ url: `orders/${id}/reject`, method: "POST", body }),
      transformResponse: unwrap<OrderDetailDto>,
      invalidatesTags: (_r, _e, { id }) => changed(id),
    }),
    dispatchOrder: build.mutation<
      OrderDetailDto,
      { id: string; note?: string; distributorId?: string }
    >({
      query: ({ id, ...body }) => ({ url: `orders/${id}/dispatch`, method: "POST", body }),
      transformResponse: unwrap<OrderDetailDto>,
      invalidatesTags: (_r, _e, { id }) => changed(id),
    }),
    deliverOrder: build.mutation<OrderDetailDto, { id: string; receivedBy: string; note?: string }>(
      {
        query: ({ id, ...body }) => ({ url: `orders/${id}/deliver`, method: "POST", body }),
        transformResponse: unwrap<OrderDetailDto>,
        invalidatesTags: (_r, _e, { id }) => changed(id),
      },
    ),
  }),
});

export const {
  useListOrdersQuery,
  useGetOrderQuery,
  usePreviewDispatchQuery,
  useApproveOrderMutation,
  useRejectOrderMutation,
  useDispatchOrderMutation,
  useDeliverOrderMutation,
} = ordersApi;
