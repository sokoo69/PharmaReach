import { baseApi, type ApiEnvelope } from "@/store/api";
import type { StockAlertDto, StockAlertRun } from "./service";

export const stockAlertsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listStockAlerts: build.query<StockAlertDto[], { depotId?: string }>({
      query: (params) => ({ url: "stock-alerts", params }),
      transformResponse: (res: ApiEnvelope<StockAlertDto[]>) => res.data,
      providesTags: ["StockAlert"],
    }),
    runStockAlerts: build.mutation<StockAlertRun, void>({
      query: () => ({ url: "stock-alerts/run", method: "POST" }),
      transformResponse: (res: ApiEnvelope<StockAlertRun>) => res.data,
      invalidatesTags: ["StockAlert"],
    }),
  }),
});

export const { useListStockAlertsQuery, useRunStockAlertsMutation } = stockAlertsApi;
