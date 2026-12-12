import { baseApi, type ApiEnvelope } from "@/store/api";
import type { MarketingOverview } from "./schema";

export const marketingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    marketingOverview: build.query<MarketingOverview, string>({
      query: (month) => ({ url: "marketing/overview", params: { month } }),
      transformResponse: (res: ApiEnvelope<MarketingOverview>) => res.data,
      // Products are edited through the products API.
      providesTags: ["Marketing", { type: "Product", id: "LIST" }, "Sample"],
    }),
  }),
});

export const { useMarketingOverviewQuery } = marketingApi;
