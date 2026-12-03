import { z } from "zod";
import { DEVICE_STATUSES, type DeviceStatus } from "./rules";

export const deviceListQuery = z.object({
  status: z.enum(DEVICE_STATUSES).optional(),
  userId: z.string().max(40).optional(),
});
export type DeviceListQuery = z.input<typeof deviceListQuery>;

export type DeviceDto = {
  id: string;
  status: DeviceStatus;
  user: { id: string; name: string; phone: string | null };
  os: string;
  browser: string;
  userAgent: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  decided: { at: string; by: string } | null;
};
