import { baseApi, type ApiEnvelope } from "@/store/api";
import type { Basis, ForecastDto } from "./schema";

export const forecastApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSalesForecast: build.query<ForecastDto, { basis: Basis; node?: string }>({
      query: ({ basis, node }) => ({
        url: "reports/forecast",
        params: { basis, ...(node && { node }) },
      }),
      transformResponse: (res: ApiEnvelope<ForecastDto>) => res.data,
    }),
  }),
});

export const { useGetSalesForecastQuery } = forecastApi;
