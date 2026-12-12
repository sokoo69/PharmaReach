import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  type FetchBaseQueryMeta,
} from "@reduxjs/toolkit/query/react";
import { deviceReasonOf, handleDeviceRevoked } from "@/lib/offline/revoked";

/** Server response envelope: { data, error, meta }. See docs/CONVENTIONS.md. */
export type ApiError = { code: string; message: string };
export type ApiMeta = {
  page?: number;
  pageSize?: number;
  total?: number;
  /** Inventory lists: total units of the filtered lines. */
  units?: number;
  /** Dues list: sum of dues over the filter (Decimal string). */
  totalDue?: string;
  /** Primary sales list: sum of values over the filter (Decimal string). */
  totalValue?: string;
};
export type ApiEnvelope<T> = { data: T; error: ApiError | null; meta?: ApiMeta };

/** Every failed query/mutation has this shape: `status` is the HTTP status or an RTK error kind. */
export type ApiQueryError = { status: number | string; data: ApiError };

const rawBaseQuery = fetchBaseQuery({ baseUrl: "/api/v1", credentials: "same-origin" });

function isEnvelope(value: unknown): value is ApiEnvelope<unknown> {
  return typeof value === "object" && value !== null && "data" in value && "error" in value;
}

function toApiQueryError(error: FetchBaseQueryError): ApiQueryError {
  if (typeof error.status === "number") {
    const body = error.data;
    if (isEnvelope(body) && body.error) return { status: error.status, data: body.error };
    return { status: error.status, data: { code: `HTTP_${error.status}`, message: "" } };
  }
  const message = "error" in error ? error.error : "";
  return { status: error.status, data: { code: error.status, message } };
}

/**
 * Successful calls return the full envelope as `data` (endpoints pick `.data` / `.meta` in
 * transformResponse). Failures, including a 2xx with `error` set, become ApiQueryError.
 */
const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  ApiQueryError,
  object,
  FetchBaseQueryMeta
> = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result.error?.status === 401) {
    const reason = deviceReasonOf(result.error.data);
    if (reason) void handleDeviceRevoked(reason);
  }
  if (result.error) return { error: toApiQueryError(result.error), meta: result.meta };
  if (isEnvelope(result.data) && result.data.error) {
    const status = result.meta?.response?.status ?? 500;
    return { error: { status, data: result.data.error }, meta: result.meta };
  }
  return { data: result.data, meta: result.meta };
};

/** Base api. Modules add endpoints with baseApi.injectEndpoints() in src/modules/<name>/api.ts. */
export const baseApi = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: [
    "User",
    "Role",
    "OrgNode",
    "Assignment",
    "Product",
    "Doctor",
    "Pharmacy",
    "TourPlan",
    "Dcr",
    "Sample",
    "Order",
    "Inventory",
    "Depot",
    "Distributor",
    "Target",
    "Expense",
    "Notification",
    "Audit",
    "Tenant",
    "Settings",
    "Import",
    "Return",
    "Due",
    "StockAlert",
    "Attendance",
    "Leave",
    "Sales",
    "Incentive",
    "Marketing",
    "Accounts",
    "Billing",
    "Plan",
  ],
  endpoints: () => ({}),
});
