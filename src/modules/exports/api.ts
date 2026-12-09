import { baseApi, type ApiEnvelope } from "@/store/api";
import type { ExportJobDto } from "./schema";

export const exportsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getExportJob: build.query<ExportJobDto, string>({
      query: (id) => `exports/jobs/${id}`,
      transformResponse: (res: ApiEnvelope<ExportJobDto>) => res.data,
    }),
  }),
});

export const { useGetExportJobQuery } = exportsApi;
