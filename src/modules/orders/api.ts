import { baseApi, type ApiEnvelope } from "@/store/api";
import type { OrderDto, OrderStatus } from "./schema";

type Page<T> = { items: T[]; total: number };

export const ordersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listOrders: build.query<
      Page<OrderDto>,
      { page?: number; pageSize?: number; status?: OrderStatus; mine?: boolean; q?: string }
    >({
      query: ({ mine, ...params }) => ({
        url: "orders",
        params: { ...params, ...(mine && { mine: "true" }) },
      }),
      transformResponse: (res: ApiEnvelope<OrderDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: [{ type: "Order", id: "LIST" }],
    }),
  }),
});

export const { useListOrdersQuery } = ordersApi;
