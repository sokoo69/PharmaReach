import { baseApi, type ApiEnvelope } from "@/store/api";
import type { MarkReadInput, NotificationDto, PreferencesDto, PreferencesInput } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const PREFS = { type: "Notification", id: "PREFERENCES" } as const;
const FEED = { type: "Notification", id: "FEED" } as const;

export const notificationsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listNotifications: build.query<
      { items: NotificationDto[]; total: number },
      { page?: number; pageSize?: number; unread?: boolean }
    >({
      query: ({ unread, ...params }) => ({
        url: "notifications",
        params: { ...params, ...(unread && { unread: "true" }) },
      }),
      transformResponse: (res: ApiEnvelope<NotificationDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
      }),
      providesTags: [FEED],
    }),
    unreadNotifications: build.query<{ unread: number }, void>({
      query: () => "notifications/unread",
      transformResponse: unwrap<{ unread: number }>,
      providesTags: [FEED],
    }),
    markNotificationsRead: build.mutation<{ unread: number }, MarkReadInput>({
      query: (body) => ({ url: "notifications/read", method: "POST", body }),
      transformResponse: unwrap<{ unread: number }>,
      invalidatesTags: [FEED],
    }),
    notificationPreferences: build.query<PreferencesDto, void>({
      query: () => "notifications/preferences",
      transformResponse: unwrap<PreferencesDto>,
      providesTags: [PREFS],
    }),
    saveNotificationPreferences: build.mutation<PreferencesDto, PreferencesInput>({
      query: (body) => ({ url: "notifications/preferences", method: "PUT", body }),
      transformResponse: unwrap<PreferencesDto>,
      invalidatesTags: [PREFS],
    }),
  }),
});

export const {
  useListNotificationsQuery,
  useUnreadNotificationsQuery,
  useMarkNotificationsReadMutation,
  useNotificationPreferencesQuery,
  useSaveNotificationPreferencesMutation,
} = notificationsApi;
