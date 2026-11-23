import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { PharmacyDto, PharmacyInput, PharmacyOptions, PharmacyStatus } from "./schema";

export type PharmacyListArgs = {
  page: number;
  pageSize: number;
  q?: string;
  status?: PharmacyStatus;
  territoryId?: string;
  overLimit?: boolean;
};
export type PharmacyListResult = { items: PharmacyDto[]; meta: ApiMeta };

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Pharmacy" as const, id: "LIST" };

/** Query params without empty filters (also used for the export link). */
export function pharmacyParams(args: Omit<PharmacyListArgs, "page" | "pageSize">) {
  return Object.fromEntries(
    Object.entries({ ...args, overLimit: args.overLimit ? "true" : undefined }).filter(
      ([, v]) => v !== undefined && v !== "",
    ),
  ) as Record<string, string>;
}

export const pharmaciesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listPharmacies: build.query<PharmacyListResult, PharmacyListArgs>({
      query: ({ page, pageSize, ...filters }) => ({
        url: "pharmacies",
        params: { page, pageSize, ...pharmacyParams(filters) },
      }),
      transformResponse: (res: ApiEnvelope<PharmacyDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    getPharmacy: build.query<PharmacyDto, string>({
      query: (id) => `pharmacies/${id}`,
      transformResponse: unwrap<PharmacyDto>,
      providesTags: (_res, _err, id) => [{ type: "Pharmacy", id }],
    }),
    getPharmacyOptions: build.query<PharmacyOptions, void>({
      query: () => "pharmacies/options",
      transformResponse: unwrap<PharmacyOptions>,
    }),
    createPharmacy: build.mutation<PharmacyDto, PharmacyInput>({
      query: (body) => ({ url: "pharmacies", method: "POST", body }),
      transformResponse: unwrap<PharmacyDto>,
      invalidatesTags: [LIST],
    }),
    updatePharmacy: build.mutation<PharmacyDto, { id: string; body: PharmacyInput }>({
      query: ({ id, body }) => ({ url: `pharmacies/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<PharmacyDto>,
      invalidatesTags: (_res, _err, { id }) => [LIST, { type: "Pharmacy", id }],
    }),
    deletePharmacy: build.mutation<null, string>({
      query: (id) => ({ url: `pharmacies/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST],
    }),
  }),
});

export const {
  useListPharmaciesQuery,
  useGetPharmacyQuery,
  useGetPharmacyOptionsQuery,
  useCreatePharmacyMutation,
  useUpdatePharmacyMutation,
  useDeletePharmacyMutation,
} = pharmaciesApi;
