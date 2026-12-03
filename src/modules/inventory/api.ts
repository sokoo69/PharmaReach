import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { StockState } from "./rules";
import type {
  AdjustInput,
  InventoryOptions,
  ReceiveInput,
  StockItemDto,
  StockMovementDto,
} from "./schema";

export type StockListArgs = {
  page: number;
  pageSize: number;
  q?: string;
  depotId?: string;
  productId?: string;
  state?: StockState;
  inStockOnly?: boolean;
};

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Inventory" as const, id: "LIST" };

export const inventoryApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listStock: build.query<{ items: StockItemDto[]; meta: ApiMeta }, StockListArgs>({
      query: ({ inStockOnly, ...args }) => ({
        url: "inventory/stock",
        params: Object.fromEntries(
          Object.entries({
            ...args,
            inStockOnly: inStockOnly === false ? "false" : undefined,
          }).filter(([, v]) => v !== undefined && v !== ""),
        ),
      }),
      transformResponse: (res: ApiEnvelope<StockItemDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    getInventoryOptions: build.query<InventoryOptions, void>({
      query: () => "inventory/options",
      transformResponse: unwrap<InventoryOptions>,
      providesTags: [{ type: "Inventory", id: "OPTIONS" }],
    }),
    listMovements: build.query<StockMovementDto[], string>({
      query: (id) => `inventory/stock/${id}/movements`,
      transformResponse: unwrap<StockMovementDto[]>,
      providesTags: (_r, _e, id) => [{ type: "Inventory", id }],
    }),
    receiveStock: build.mutation<StockItemDto, ReceiveInput>({
      query: (body) => ({ url: "inventory/receive", method: "POST", body }),
      transformResponse: unwrap<StockItemDto>,
      invalidatesTags: (res) => [
        LIST,
        ...(res ? [{ type: "Inventory" as const, id: res.id }] : []),
      ],
    }),
    adjustStock: build.mutation<StockItemDto, { id: string; body: AdjustInput }>({
      query: ({ id, body }) => ({ url: `inventory/stock/${id}/adjust`, method: "POST", body }),
      transformResponse: unwrap<StockItemDto>,
      invalidatesTags: (_r, _e, { id }) => [LIST, { type: "Inventory", id }],
    }),
  }),
});

export const {
  useListStockQuery,
  useGetInventoryOptionsQuery,
  useListMovementsQuery,
  useReceiveStockMutation,
  useAdjustStockMutation,
} = inventoryApi;
