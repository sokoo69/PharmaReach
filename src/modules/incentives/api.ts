import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  AchievementMonth,
  IncentiveRuleInput,
  LeaderboardRow,
  MpoDetail,
  RuleDto,
} from "./schema";
import type { TargetType } from "@/modules/targets/schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const incentivesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAchievement: build.query<AchievementMonth, string>({
      query: (month) => ({ url: "achievement", params: { month } }),
      transformResponse: unwrap<AchievementMonth>,
      providesTags: ["Target", "Incentive"],
    }),
    getLeaderboard: build.query<
      LeaderboardRow[],
      { month: string; basis: TargetType; level: "MPO" | "AREA" }
    >({
      query: (params) => ({ url: "leaderboard", params }),
      transformResponse: unwrap<LeaderboardRow[]>,
      providesTags: ["Target"],
    }),
    getIncentiveDetail: build.query<MpoDetail, { month: string; mpoId?: string }>({
      query: (params) => ({ url: "incentives/detail", params }),
      transformResponse: unwrap<MpoDetail>,
      providesTags: ["Incentive"],
    }),
    getIncentiveRule: build.query<RuleDto | null, void>({
      query: () => "incentives/rule",
      transformResponse: unwrap<RuleDto | null>,
      providesTags: ["Incentive"],
    }),
    saveIncentiveRule: build.mutation<RuleDto, IncentiveRuleInput>({
      query: (body) => ({ url: "incentives/rule", method: "PUT", body }),
      transformResponse: unwrap<RuleDto>,
      invalidatesTags: ["Incentive"],
    }),
    calculateIncentives: build.mutation<{ count: number; total: string }, string>({
      query: (month) => ({ url: "incentives/calculate", method: "POST", body: { month } }),
      transformResponse: unwrap<{ count: number; total: string }>,
      invalidatesTags: ["Incentive"],
    }),
  }),
});

export const {
  useGetAchievementQuery,
  useGetLeaderboardQuery,
  useGetIncentiveDetailQuery,
  useGetIncentiveRuleQuery,
  useSaveIncentiveRuleMutation,
  useCalculateIncentivesMutation,
} = incentivesApi;
