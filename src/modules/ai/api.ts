import { baseApi, type ApiEnvelope } from "@/store/api";
import type { NextBestDto } from "./schema";

export const aiApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getNextBest: build.query<NextBestDto, void>({
      query: () => "me/next-best",
      transformResponse: (res: ApiEnvelope<NextBestDto>) => res.data,
      providesTags: [{ type: "Doctor", id: "LIST" }, "Dcr", "Settings"],
    }),
  }),
});

export const { useGetNextBestQuery } = aiApi;
