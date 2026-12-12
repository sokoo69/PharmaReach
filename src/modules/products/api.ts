import { baseApi, type ApiEnvelope, type ApiMeta } from "@/store/api";
import type { ProductDto, ProductInput, PromotionInput } from "./schema";

export type ProductListArgs = {
  page: number;
  pageSize: number;
  q?: string;
  focus?: "focus" | "regular";
};
export type ProductListResult = { items: ProductDto[]; meta: ApiMeta };

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;
const LIST = { type: "Product" as const, id: "LIST" };

export const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listProducts: build.query<ProductListResult, ProductListArgs>({
      query: ({ page, pageSize, q, focus }) => ({
        url: "products",
        params: { page, pageSize, ...(q && { q }), ...(focus && { focus }) },
      }),
      transformResponse: (res: ApiEnvelope<ProductDto[]>) => ({
        items: res.data,
        meta: res.meta ?? {},
      }),
      providesTags: [LIST],
    }),
    createProduct: build.mutation<ProductDto, ProductInput>({
      query: (body) => ({ url: "products", method: "POST", body }),
      transformResponse: unwrap<ProductDto>,
      invalidatesTags: [LIST],
    }),
    updateProduct: build.mutation<ProductDto, { id: string; body: ProductInput }>({
      query: ({ id, body }) => ({ url: `products/${id}`, method: "PATCH", body }),
      transformResponse: unwrap<ProductDto>,
      invalidatesTags: [LIST],
    }),
    setPromotion: build.mutation<ProductDto, { id: string; body: PromotionInput }>({
      query: ({ id, body }) => ({ url: `products/${id}/promotion`, method: "PATCH", body }),
      transformResponse: unwrap<ProductDto>,
      invalidatesTags: [LIST],
    }),
    deleteProduct: build.mutation<null, string>({
      query: (id) => ({ url: `products/${id}`, method: "DELETE" }),
      invalidatesTags: [LIST],
    }),
  }),
});

export const {
  useListProductsQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useDeleteProductMutation,
  useSetPromotionMutation,
} = productsApi;
