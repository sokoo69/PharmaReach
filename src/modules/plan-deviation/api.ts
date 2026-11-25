import { baseApi, type ApiEnvelope } from "@/store/api";
import type { DeviationReport, FieldPerson } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const planDeviationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listFieldPeople: build.query<FieldPerson[], void>({
      query: () => "plan-deviation/people",
      transformResponse: unwrap<FieldPerson[]>,
    }),
    getDeviation: build.query<DeviationReport, { userId: string; month: string }>({
      query: ({ userId, month }) => `plan-deviation/${userId}/${month}`,
      transformResponse: unwrap<DeviationReport>,
      providesTags: (_res, _err, { userId, month }) => [
        { type: "TourPlan", id: `deviation-${userId}-${month}` },
        { type: "Dcr", id: "LIST" },
      ],
    }),
  }),
});

export const { useListFieldPeopleQuery, useGetDeviationQuery } = planDeviationApi;
