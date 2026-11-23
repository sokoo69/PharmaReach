import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type {
  AssignRolesInput,
  UserCreated,
  UserCreateInput,
  UserListItem,
  UserStatus,
  UserUpdateInput,
} from "./schema";

export type UserListArgs = { page: number; pageSize: number; q?: string; status?: UserStatus };
export type UserListResult = { items: UserListItem[]; meta: ApiMeta };

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "User" as const, id: "LIST" };

export const usersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listUsers: build.query<UserListResult, UserListArgs>({
      query: ({ page, pageSize, q, status }) => ({
        url: "users",
        params: { page, pageSize, ...(q && { q }), ...(status && { status }) },
      }),
      transformResponse: (res: ApiEnvelope<UserListItem[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    getUser: build.query<UserListItem, string>({
      query: (id) => `users/${id}`,
      transformResponse: unwrap<UserListItem>,
      providesTags: (_res, _err, id) => [{ type: "User", id }],
    }),
    createUser: build.mutation<UserCreated, UserCreateInput>({
      query: (body) => ({ url: "users", method: "POST", body }),
      transformResponse: unwrap<UserCreated>,
      invalidatesTags: [LIST, { type: "Role", id: "LIST" }],
    }),
    updateUser: build.mutation<UserListItem, { id: string; body: UserUpdateInput }>({
      query: ({ id, body }) => ({ url: `users/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<UserListItem>,
      invalidatesTags: (_res, _err, { id }) => [LIST, { type: "User", id }],
    }),
    setUserRoles: build.mutation<UserListItem, { id: string; body: AssignRolesInput }>({
      query: ({ id, body }) => ({ url: `users/${id}/roles`, method: "PUT", body }),
      transformResponse: unwrap<UserListItem>,
      invalidatesTags: (_res, _err, { id }) => [
        LIST,
        { type: "User", id },
        { type: "Role", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListUsersQuery,
  useGetUserQuery,
  useCreateUserMutation,
  useUpdateUserMutation,
  useSetUserRolesMutation,
} = usersApi;
