import { createApi } from "@reduxjs/toolkit/query/react";
import { adminBaseQuery } from "./baseQueryWithReauth";

export type StockState = "new" | "negative" | "zero" | "low" | "ok";
export type StockKind = "product" | "ingredient";

export interface StockRow {
  /** null for a product that was never counted */
  item: number | null;
  product: number | null;
  name: string;
  category: string;
  unit: string;
  on_hand: number | null;
  low_level: number | null;
  counted_at: string | null;
  state: StockState;
}

export interface StockMovement {
  id: number;
  at: string;
  kind: number;
  kind_name: string;
  qty: number;
  balance: number;
  counted: number | null;
  covered: boolean;
  note: string;
  by: string;
  invoice: string;
}

export interface StockReportRow {
  item: number;
  name: string;
  category: string;
  unit: string;
  beginning: number;
  added: number;
  sold: number;
  returned: number;
  taken: number;
  corrected: number;
  ending: number;
}

export interface Ingredient {
  id: number;
  name: string;
  unit: string;
  is_active: boolean;
}

export interface RecipeRow {
  id: number;
  name: string;
  category: string;
  counted: boolean;
  lines: { item: number; name: string; unit: string; qty: number }[];
}

/** What the system thinks is left, per product id */
export type StockLeft = Record<string, { left: number; low: boolean }>;

interface Page<T> {
  count: number;
  results: T[];
}
interface PageArgs {
  bid: number;
  page: number;
  pageSize: number;
  search?: string;
}
interface Answer {
  success: boolean;
}

const base = "/transactions/stock";
const get = (name: string, params: object) => ({
  url: `${base}/${name}/`,
  method: "GET",
  params,
});
const send = (name: string, body: object, method = "POST") => ({
  url: `${base}/${name}/`,
  method,
  body,
});

export const stockApi = createApi({
  reducerPath: "stockApi",
  baseQuery: adminBaseQuery,
  tagTypes: ["stock"],
  // Sales change it all the time, so never show what was seen before
  refetchOnMountOrArgChange: true,
  endpoints: (builder) => ({
    getStockLeft: builder.query<StockLeft, number>({
      query: (bid) => ({ ...get("get_left", { bid }), timeout: 15_000 }),
      transformResponse: (res: { data: StockLeft }) => res.data,
      keepUnusedDataFor: 0,
    }),
    getStock: builder.query<
      Page<StockRow> & {
        summary: { all: number; attention: number; new: number };
      },
      PageArgs & { kind: StockKind; show: string }
    >({
      query: (args) => get("get_stock", args),
      providesTags: ["stock"],
    }),
    getStockMovements: builder.query<
      Page<StockMovement>,
      PageArgs & { item: number }
    >({
      query: (args) => get("get_movements", args),
      providesTags: ["stock"],
    }),
    getStockReport: builder.query<
      Page<StockReportRow>,
      PageArgs & { kind: StockKind; start_date?: string; end_date?: string }
    >({
      query: (args) => get("get_report", args),
      providesTags: ["stock"],
    }),
    getIngredients: builder.query<Ingredient[], number>({
      query: (bid) => get("get_ingredients", { bid }),
      transformResponse: (res: { data: Ingredient[] }) => res.data,
      providesTags: ["stock"],
    }),
    getRecipes: builder.query<Page<RecipeRow>, PageArgs>({
      query: (args) => get("get_recipes", args),
      providesTags: ["stock"],
    }),
    countStock: builder.mutation<
      Answer & { older: string[] },
      {
        branch: number;
        sentAt: string;
        note?: string;
        counts: {
          item: number | null;
          product: number | null;
          counted: string;
          at: string;
        }[];
      }
    >({
      query: (body) => send("count", body),
      invalidatesTags: ["stock"],
    }),
    moveStock: builder.mutation<
      Answer & { on_hand: number },
      {
        branch: number;
        item: number;
        kind: "add" | "take";
        qty: string;
        note: string;
        clientRef: string;
      }
    >({
      query: (body) => send("move", body),
      invalidatesTags: ["stock"],
    }),
    updateStock: builder.mutation<
      Answer,
      { branch: number; item: number; low_level?: string; stop?: boolean }
    >({
      query: (body) => send("up_stock", body, "PUT"),
      invalidatesTags: ["stock"],
    }),
    saveIngredient: builder.mutation<
      Answer & { id: number },
      {
        branch: number;
        id?: number;
        name: string;
        unit: string;
        is_active: boolean;
      }
    >({
      query: (body) => send("save_ingredient", body),
      invalidatesTags: ["stock"],
    }),
    saveRecipe: builder.mutation<
      Answer,
      {
        branch: number;
        product: number;
        lines: { item: number; qty: string }[];
      }
    >({
      query: (body) => send("save_recipe", body),
      invalidatesTags: ["stock"],
    }),
  }),
});

export const {
  useGetStockQuery,
  useGetStockMovementsQuery,
  useGetStockReportQuery,
  useGetIngredientsQuery,
  useGetRecipesQuery,
  useCountStockMutation,
  useMoveStockMutation,
  useUpdateStockMutation,
  useSaveIngredientMutation,
  useSaveRecipeMutation,
} = stockApi;
