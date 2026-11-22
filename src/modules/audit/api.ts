import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { AuditEntryDto, AuditFacets } from "./schema";

export type AuditListArgs = {
  page: number;
  pageSize: number;
  actorId?: string;
  entity?: string;
  from?: string;
  to?: string;
};

/** Drop empty filters so they are not sent as `?actorId=`. */
const clean = (args: AuditListArgs) =>
  Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== ""));

export const auditApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listAudit: build.query<{ items: AuditEntryDto[]; meta: ApiMeta }, AuditListArgs>({
      query: (args) => ({ url: "audit", params: clean(args) }),
      transformResponse: (res: ApiEnvelope<AuditEntryDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [{ type: "Audit", id: "LIST" }],
    }),
    auditFacets: build.query<AuditFacets, void>({
      query: () => "audit/facets",
      transformResponse: (res: ApiEnvelope<AuditFacets>) => res.data,
      providesTags: [{ type: "Audit", id: "FACETS" }],
    }),
  }),
});

export const { useListAuditQuery, useAuditFacetsQuery } = auditApi;
