import { baseApi, type ApiEnvelope } from "@/store/api";
import type { ImportDto, ImportType } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const importsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listImports: build.query<ImportDto[], ImportType>({
      query: (type) => ({ url: "imports", params: { type } }),
      transformResponse: unwrap<ImportDto[]>,
      providesTags: [{ type: "Import", id: "LIST" }],
    }),
    getImport: build.query<ImportDto, string>({
      query: (id) => `imports/${id}`,
      transformResponse: unwrap<ImportDto>,
      providesTags: (_res, _err, id) => [{ type: "Import", id }],
    }),
    uploadImport: build.mutation<ImportDto, { type: ImportType; file: File }>({
      query: ({ type, file }) => {
        const body = new FormData();
        body.set("type", type);
        body.set("file", file);
        return { url: "imports", method: "POST", body };
      },
      transformResponse: unwrap<ImportDto>,
      invalidatesTags: [{ type: "Import", id: "LIST" }],
    }),
    confirmImport: build.mutation<ImportDto, string>({
      query: (id) => ({ url: `imports/${id}/confirm`, method: "POST" }),
      transformResponse: unwrap<ImportDto>,
      invalidatesTags: (_res, _err, id) => [
        { type: "Import", id },
        { type: "Import", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListImportsQuery,
  useGetImportQuery,
  useUploadImportMutation,
  useConfirmImportMutation,
} = importsApi;
