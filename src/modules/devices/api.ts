import { baseApi, type ApiEnvelope } from "@/store/api";
import type { DeviceStatus } from "./rules";
import type { DeviceDto } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const DEVICES = { type: "User" as const, id: "DEVICES" };

export const devicesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDevices: build.query<DeviceDto[], { status?: DeviceStatus }>({
      query: (params) => ({ url: "devices", params }),
      transformResponse: unwrap<DeviceDto[]>,
      providesTags: [DEVICES],
    }),
    approveDevice: build.mutation<DeviceDto, string>({
      query: (id) => ({ url: `devices/${id}/approve`, method: "POST" }),
      transformResponse: unwrap<DeviceDto>,
      invalidatesTags: [DEVICES],
    }),
    lockDevice: build.mutation<DeviceDto, string>({
      query: (id) => ({ url: `devices/${id}/lock`, method: "POST" }),
      transformResponse: unwrap<DeviceDto>,
      invalidatesTags: [DEVICES],
    }),
  }),
});

export const { useListDevicesQuery, useApproveDeviceMutation, useLockDeviceMutation } = devicesApi;
