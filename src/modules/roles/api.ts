import { baseApi, type ApiEnvelope } from "@/store/api";
import type { RoleDto, RoleInput } from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const rolesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listRoles: build.query<RoleDto[], void>({
      query: () => "roles",
      transformResponse: unwrap<RoleDto[]>,
      providesTags: (roles = []) => [
        ...roles.map((r) => ({ type: "Role" as const, id: r.id })),
        { type: "Role", id: "LIST" },
      ],
    }),
    getRole: build.query<RoleDto, string>({
      query: (id) => `roles/${id}`,
      transformResponse: unwrap<RoleDto>,
      providesTags: (_res, _err, id) => [{ type: "Role", id }],
    }),
    createRole: build.mutation<RoleDto, RoleInput>({
      query: (body) => ({ url: "roles", method: "POST", body }),
      transformResponse: unwrap<RoleDto>,
      invalidatesTags: [{ type: "Role", id: "LIST" }],
    }),
    updateRole: build.mutation<RoleDto, { id: string; body: RoleInput }>({
      query: ({ id, body }) => ({ url: `roles/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<RoleDto>,
      invalidatesTags: (_res, _err, { id }) => [
        { type: "Role", id },
        { type: "Role", id: "LIST" },
        { type: "User", id: "LIST" },
      ],
    }),
    deleteRole: build.mutation<null, string>({
      query: (id) => ({ url: `roles/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "Role", id: "LIST" }],
    }),
  }),
});

export const {
  useListRolesQuery,
  useGetRoleQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
