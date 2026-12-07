import { baseApi, type ApiEnvelope } from "@/store/api";
import type {
  ExpenseDto,
  ExpensePreview,
  ExpenseStatus,
  ExpenseSubmitInput,
  ExpenseSummary,
  ReimburseInput,
} from "./schema";

const unwrap = <T>(res: ApiEnvelope<T>) => res.data;

export const expensesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getExpensePreview: build.query<ExpensePreview, string>({
      query: (day) => ({ url: "expenses/preview", params: { day } }),
      transformResponse: unwrap<ExpensePreview>,
      providesTags: ["Expense"],
    }),
    listExpenses: build.query<
      { items: ExpenseDto[]; total: number; totalAmount: string },
      {
        page?: number;
        pageSize?: number;
        status?: ExpenseStatus;
        month?: string;
        mine?: boolean;
        q?: string;
      }
    >({
      query: ({ mine, ...params }) => ({
        url: "expenses",
        params: { ...params, ...(mine && { mine: "true" }) },
      }),
      transformResponse: (res: ApiEnvelope<ExpenseDto[]>) => ({
        items: res.data,
        total: res.meta?.total ?? res.data.length,
        totalAmount: res.meta?.totalDue ?? "0.00",
      }),
      providesTags: ["Expense"],
    }),
    submitExpense: build.mutation<ExpenseDto, ExpenseSubmitInput>({
      query: (body) => ({ url: "expenses", method: "POST", body }),
      transformResponse: unwrap<ExpenseDto>,
      invalidatesTags: ["Expense"],
    }),
    decideExpense: build.mutation<
      ExpenseDto,
      { id: string; decision: "APPROVE" | "REJECT"; note?: string }
    >({
      query: ({ id, ...body }) => ({ url: `expenses/${id}/decision`, method: "POST", body }),
      transformResponse: unwrap<ExpenseDto>,
      invalidatesTags: ["Expense"],
    }),
    getExpenseSummary: build.query<ExpenseSummary, string>({
      query: (month) => ({ url: "expenses/summary", params: { month } }),
      transformResponse: unwrap<ExpenseSummary>,
      providesTags: ["Expense"],
    }),
    reimburseExpenses: build.mutation<{ count: number; total: string }, ReimburseInput>({
      query: (body) => ({ url: "expenses/reimburse", method: "POST", body }),
      transformResponse: unwrap<{ count: number; total: string }>,
      invalidatesTags: ["Expense"],
    }),
  }),
});

export const {
  useGetExpenseSummaryQuery,
  useReimburseExpensesMutation,
  useGetExpensePreviewQuery,
  useListExpensesQuery,
  useSubmitExpenseMutation,
  useDecideExpenseMutation,
} = expensesApi;
