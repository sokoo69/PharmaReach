import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { DoctorClass, DoctorDto, DoctorInput, DoctorOptions } from "./schema";

export type DoctorListArgs = {
  page: number;
  pageSize: number;
  q?: string;
  doctorClass?: DoctorClass;
  specialty?: string;
  territoryId?: string;
};
export type DoctorListResult = { items: DoctorDto[]; meta: ApiMeta };

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Doctor" as const, id: "LIST" };
const OPTIONS = { type: "Doctor" as const, id: "OPTIONS" };

/** Drops empty filters so the URL (and cache key) stays clean. */
const clean = (args: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== ""));

export const doctorsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDoctors: build.query<DoctorListResult, DoctorListArgs>({
      query: (args) => ({ url: "doctors", params: clean(args) }),
      transformResponse: (res: ApiEnvelope<DoctorDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    getDoctor: build.query<DoctorDto, string>({
      query: (id) => `doctors/${id}`,
      transformResponse: unwrap<DoctorDto>,
      providesTags: (_res, _err, id) => [{ type: "Doctor", id }],
    }),
    getDoctorOptions: build.query<DoctorOptions, void>({
      query: () => "doctors/options",
      transformResponse: unwrap<DoctorOptions>,
      providesTags: [OPTIONS],
    }),
    createDoctor: build.mutation<DoctorDto, DoctorInput>({
      query: (body) => ({ url: "doctors", method: "POST", body }),
      transformResponse: unwrap<DoctorDto>,
      invalidatesTags: [LIST, OPTIONS],
    }),
    updateDoctor: build.mutation<DoctorDto, { id: string; body: DoctorInput }>({
      query: ({ id, body }) => ({ url: `doctors/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<DoctorDto>,
      invalidatesTags: (_res, _err, { id }) => [LIST, OPTIONS, { type: "Doctor", id }],
    }),
    deleteDoctor: build.mutation<null, string>({
      query: (id) => ({ url: `doctors/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST, OPTIONS],
    }),
  }),
});

export const {
  useListDoctorsQuery,
  useGetDoctorQuery,
  useGetDoctorOptionsQuery,
  useCreateDoctorMutation,
  useUpdateDoctorMutation,
  useDeleteDoctorMutation,
} = doctorsApi;
export { clean as cleanParams };
