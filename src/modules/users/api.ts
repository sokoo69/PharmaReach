import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { AssignRolesInput, UserListItem } from "./schema";

export type UserListArgs = { page: number; pageSize: number; q?: string };
export type UserListResult = { items: UserListItem[]; meta: ApiMeta };

export const usersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listUsers: build.query<UserListResult, UserListArgs>({
      query: ({ page, pageSize, q }) => ({
        url: "users",
        params: { page, pageSize, ...(q && { q }) },
      }),
      transformResponse: (res: ApiEnvelope<UserListItem[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [{ type: "User", id: "LIST" }],
    }),
    setUserRoles: build.mutation<UserListItem, { id: string; body: AssignRolesInput }>({
      query: ({ id, body }) => ({ url: `users/${id}/roles`, method: "PUT", body }),
      transformResponse: (res: ApiEnvelope<UserListItem>) => res.data,
      invalidatesTags: [
        { type: "User", id: "LIST" },
        { type: "Role", id: "LIST" },
      ],
    }),
  }),
});

export const { useListUsersQuery, useSetUserRolesMutation } = usersApi;
