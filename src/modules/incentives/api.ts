import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  AchievementMonth,
  DisputeDto,
  DisputeStatus,
  LeaderboardRow,
  MpoDetail,
  PayoutInput,
  PeriodDto,
  PolicyDto,
  ProposalDto,
  ProposalInput,
} from "./schema";
import type { TargetType } from "@/modules/targets/schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

type CalcResult = { count: number; changed: number; total: string };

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
    getIncentivePolicy: build.query<PolicyDto, void>({
      query: () => "incentives/policy",
      transformResponse: unwrap<PolicyDto>,
      providesTags: ["Incentive"],
    }),
    proposeIncentiveRule: build.mutation<ProposalDto, ProposalInput>({
      query: (body) => ({ url: "incentives/policy", method: "POST", body }),
      transformResponse: unwrap<ProposalDto>,
      invalidatesTags: ["Incentive"],
    }),
    decideIncentiveProposal: build.mutation<
      ProposalDto,
      { id: string; decision: "APPROVE" | "REJECT"; note?: string | null }
    >({
      query: ({ id, ...body }) => ({
        url: `incentives/policy/${id}/decision`,
        method: "POST",
        body,
      }),
      transformResponse: unwrap<ProposalDto>,
      invalidatesTags: ["Incentive"],
    }),
    withdrawIncentiveProposal: build.mutation<ProposalDto, string>({
      query: (id) => ({ url: `incentives/policy/${id}/withdraw`, method: "POST" }),
      transformResponse: unwrap<ProposalDto>,
      invalidatesTags: ["Incentive"],
    }),
    getIncentivePeriod: build.query<PeriodDto, string>({
      query: (month) => ({ url: "incentives/period", params: { month } }),
      transformResponse: unwrap<PeriodDto>,
      providesTags: ["Incentive"],
    }),
    freezeIncentivePeriod: build.mutation<PeriodDto, string>({
      query: (month) => ({ url: "incentives/period/freeze", method: "POST", body: { month } }),
      transformResponse: unwrap<PeriodDto>,
      invalidatesTags: ["Incentive"],
    }),
    reopenIncentivePeriod: build.mutation<PeriodDto, { month: string; reason: string }>({
      query: (body) => ({ url: "incentives/period/reopen", method: "POST", body }),
      transformResponse: unwrap<PeriodDto>,
      invalidatesTags: ["Incentive"],
    }),
    payIncentivePeriod: build.mutation<PeriodDto, PayoutInput>({
      query: (body) => ({ url: "incentives/period/payout", method: "POST", body }),
      transformResponse: unwrap<PeriodDto>,
      invalidatesTags: ["Incentive"],
    }),
    calculateIncentives: build.mutation<CalcResult, { month: string; reason?: string | null }>({
      query: (body) => ({ url: "incentives/calculate", method: "POST", body }),
      transformResponse: unwrap<CalcResult>,
      invalidatesTags: ["Incentive"],
    }),
    listIncentiveDisputes: build.query<DisputeDto[], { month: string; status?: DisputeStatus }>({
      query: (params) => ({ url: "incentives/disputes", params }),
      transformResponse: unwrap<DisputeDto[]>,
      providesTags: ["Incentive"],
    }),
    createIncentiveDispute: build.mutation<DisputeDto, { month: string; reason: string }>({
      query: (body) => ({ url: "incentives/disputes", method: "POST", body }),
      transformResponse: unwrap<DisputeDto>,
      invalidatesTags: ["Incentive"],
    }),
    resolveIncentiveDispute: build.mutation<
      DisputeDto,
      { id: string; decision: "RESOLVE" | "REJECT"; note: string }
    >({
      query: ({ id, ...body }) => ({
        url: `incentives/disputes/${id}/resolve`,
        method: "POST",
        body,
      }),
      transformResponse: unwrap<DisputeDto>,
      invalidatesTags: ["Incentive"],
    }),
  }),
});

export const {
  useGetAchievementQuery,
  useGetLeaderboardQuery,
  useGetIncentiveDetailQuery,
  useGetIncentivePolicyQuery,
  useProposeIncentiveRuleMutation,
  useDecideIncentiveProposalMutation,
  useWithdrawIncentiveProposalMutation,
  useGetIncentivePeriodQuery,
  useFreezeIncentivePeriodMutation,
  useReopenIncentivePeriodMutation,
  usePayIncentivePeriodMutation,
  useCalculateIncentivesMutation,
  useListIncentiveDisputesQuery,
  useCreateIncentiveDisputeMutation,
  useResolveIncentiveDisputeMutation,
} = incentivesApi;
