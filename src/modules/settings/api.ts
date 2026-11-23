import { baseApi, type ApiEnvelope } from "@/store/api";
import type { CompanySettings } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCompanySettings: build.query<CompanySettings, void>({
      query: () => "settings",
      transformResponse: unwrap<CompanySettings>,
      providesTags: ["Settings"],
    }),
    updateCompanySettings: build.mutation<CompanySettings, CompanySettings>({
      query: (body) => ({ url: "settings", method: "PUT", body }),
      transformResponse: unwrap<CompanySettings>,
      invalidatesTags: ["Settings"],
    }),
  }),
});

export const { useGetCompanySettingsQuery, useUpdateCompanySettingsMutation } = settingsApi;
