import { baseApi, type ApiEnvelope } from "@/store/api";
import type { Drilldown, LiveTeam, NodeRef } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const params = (node?: string) => (node ? { node } : undefined);

export const dashboardsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getLiveTeam: build.query<LiveTeam, string | undefined>({
      query: (node) => ({ url: "dashboard/live", params: params(node) }),
      transformResponse: unwrap<LiveTeam>,
    }),
    getDrilldown: build.query<Drilldown, string | undefined>({
      query: (node) => ({ url: "dashboard/drilldown", params: params(node) }),
      transformResponse: unwrap<Drilldown>,
    }),
    getReachableUnits: build.query<NodeRef[], void>({
      query: () => "dashboard/units",
      transformResponse: unwrap<NodeRef[]>,
    }),
  }),
});

export const { useGetLiveTeamQuery, useGetDrilldownQuery, useGetReachableUnitsQuery } =
  dashboardsApi;
