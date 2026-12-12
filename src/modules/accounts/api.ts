import { baseApi, type ApiEnvelope } from "@/store/api";
import type { AccountsOverview } from "./schema";

export const accountsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    accountsOverview: build.query<AccountsOverview, string>({
      query: (month) => ({ url: "accounts/overview", params: { month } }),
      transformResponse: (res: ApiEnvelope<AccountsOverview>) => res.data,
      providesTags: ["Accounts", "Expense", "Incentive", "Attendance", "Leave"],
    }),
  }),
});

export const { useAccountsOverviewQuery } = accountsApi;
