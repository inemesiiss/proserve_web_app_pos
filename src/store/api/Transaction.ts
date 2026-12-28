import { createApi } from "@reduxjs/toolkit/query/react";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import type {
  //   Product,
  ProductWrapper,
  TransactionApiResponse,
  CategorizedProduct,
  ProductCategory,
  CategoryApiResponse,
} from "@/types/transaction";
import type { BranchDiscount } from "./Discounts";

/** What get_catalog returns for a branch */
export interface PosCatalog {
  products: (ProductWrapper & {
    barcode: string | null;
    category: number | null;
    vatable?: boolean;
  })[];
  categories: ProductCategory[];
  discounts: BranchDiscount[];
}

export interface CatalogResponse {
  success: boolean;
  changed: boolean;
  version: string;
  data: PosCatalog | null;
}

export type PaymentMethod = "cash" | "gcash" | "maya";

export interface SalePayload {
  /** Unique per sale: the server records the same id only once */
  clientRef?: string;
  /** Invoice number printed when the sale was made offline */
  clientInvoice?: string;
  soldAt?: string;
  /** What the clock of this terminal says when it is sent */
  sentAt?: string;
  branchId?: number;
  purchase: {
    cashierId: number;
    grandTotal: number;
    subTotal: number;
    cashReceived: number;
    paymentMethod?: PaymentMethod;
    paymentReference?: string;
    totalDiscount: number;
    status: string;
    terminalId?: number;
    orderDiscCategory?: "voucher" | "sc-pwd" | "manual";
    manualTypeDiscc?: "fixed" | "percentage";
    manualDiscVal?: number;
    manualTotalDiscVal?: number;
    manualDiscNote?: string;
    manualDiscBy?: number;
    /** SC/PWD card for the whole order: no VAT, then this % off each item */
    cardPercent?: number;
  };
  items: Array<{
    productId: number;
    branchProdId: number;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    productName: string;
    /** What the receipt says, so the server records the same */
    vatable?: boolean;
    customization?: any;
    // Void tracking
    is_voided?: boolean;
    voided_at?: string;
    voided_reason?: string;
    // Discount tracking
    discount?: number;
    discounted_at?: string;
    discount_type?: "pwd" | "sc" | "manual" | "percentage";
    discount_note?: string;
    discount_id?: number;
  }>;
}

/** A sale must not hang on a bad connection: it is stored locally instead */
const SALE_TIMEOUT_MS = 10_000;
const SHIFT_TIMEOUT_MS = 15_000;

/** For something that may have happened earlier, without a connection */
interface FromTerminal {
  /** Unique id: the server records the same one only once */
  clientRef?: string;
  at?: string;
  sentAt?: string;
}

/**
 * Categorizes a product based on p_type and compositions
 * A product is customizable if it has compositions (regardless of has_variance flag)
 * Returns a FLATTENED structure without redundant wrapper or duplicate fields
 */
export const categorizeProduct = (
  wrapper: ProductWrapper,
): CategorizedProduct => {
  const product = wrapper.product;
  const branch_prod_id = wrapper.id;
  const hasCompositions = product.has_variance;

  let type: "individual" | "individual-variance" | "bundle" | "bundle-variance";

  if (product.p_type === 1) {
    // Individual product
    type = hasCompositions ? "individual-variance" : "individual";
  } else {
    // Bundle product (p_type === 2)
    type = hasCompositions ? "bundle-variance" : "bundle";
  }

  return {
    id: product.id,
    branch_prod_id: branch_prod_id,
    prod_name: product.prod_name,
    prod_code: product.prod_code,
    prod_categ: product.prod_categ,
    p_type: product.p_type,
    image: product.image,
    compositions: product.compositions,
    type,
    basePrice: product.base_price ?? 0,
    has_variance: product.has_variance,
    isActive: product.is_active,
  };
};

/**
 * Filters active products from API response
 */
const filterActiveProducts = (response: TransactionApiResponse) => {
  return response.data.filter((pw) => pw.is_active && pw.product.is_active);
};

/**
 * Query params for get_branch_products
 */
interface GetBranchProductsParams {
  branchId: number;
  category?: number | null; // category ID, null or undefined for "All"
  search?: string; // search keyword
}

/**
 * Transaction API - Handles all product queries and transaction mutations
 */
export const transactionApi = createApi({
  reducerPath: "transactionApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["products", "categories"],
  endpoints: (builder) => ({
    /**
     * Query: Get all branch products
     * GET /api/transactions/cashier/get_branch_products?bid=1&category=2&search=burger
     * Returns all products categorized by p_type and compositions
     */
    getBranchProducts: builder.query<
      CategorizedProduct[],
      GetBranchProductsParams
    >({
      query: ({ branchId, category, search }) => {
        // Build query string
        const params = new URLSearchParams();
        params.append("bid", branchId.toString());
        if (category) {
          params.append("category", category.toString());
        }
        if (search && search.trim()) {
          params.append("search", search.trim());
        }
        return {
          url: `/transactions/cashier/get_branch_products?${params.toString()}`,
          method: "GET",
        };
      },
      transformResponse: (response: TransactionApiResponse) => {
        const activeProducts = filterActiveProducts(response);
        return activeProducts.map(categorizeProduct);
      },
      providesTags: ["products"],
    }),

    /**
     * Query: Everything the POS sells, in one call
     * GET /api/transactions/cashier/get_catalog?bid=1&version=abc
     * Answers only { changed: false } when the version is still the newest
     */
    getCatalog: builder.query<
      CatalogResponse,
      { branchId: number; version?: string }
    >({
      query: ({ branchId, version }) => ({
        url: `/transactions/cashier/get_catalog/?bid=${branchId}&version=${version ?? ""}`,
        method: "GET",
        timeout: 20_000,
      }),
      keepUnusedDataFor: 0,
    }),

    /**
     * Mutation: Send a sale that was made offline
     * POST /api/transactions/cashier/sync_offline_transaction
     */
    /** The invoice series of this terminal: prefix and last used number */
    registerDevice: builder.mutation<
      { prefix: string; last: number },
      { branchId: number; deviceId: string }
    >({
      query: (body) => ({
        url: `/transactions/cashier/register_device/`,
        method: "POST",
        body,
        timeout: SALE_TIMEOUT_MS,
      }),
    }),

    syncOfflineTransaction: builder.mutation<
      { success: boolean; invoiceNum: string },
      SalePayload
    >({
      query: (payload) => ({
        url: `/transactions/cashier/sync_offline_transaction/`,
        method: "POST",
        body: payload,
        timeout: 30_000,
      }),
    }),

    /**
     * Query: Get product categories for sidebar
     * GET /api/transactions/cashier/get_category_products?cid=1
     * Returns all active categories for a client/branch
     * Defaults to "All" if no categories found
     */
    getCategories: builder.query<ProductCategory[], number>({
      query: (clientId) => ({
        url: `/transactions/cashier/get_category_products?cid=${clientId}`,
        method: "GET",
      }),
      transformResponse: (response: CategoryApiResponse) => {
        // Return categories from API response
        // If empty, the sidebar will default to showing "All"
        return response.data || [];
      },
      providesTags: ["categories"],
    }),

    /**
     * Mutation: Create cashier transaction
     * POST /api/transactions/cashier/create_cashier_transaction
     * Creates a new transaction with items and returns invoice number
     */
    createCashierTransaction: builder.mutation<
      {
        success: boolean;
        invoiceNum: string;
        orderNum?: string;
        transactionId?: number;
        message?: string;
      },
      SalePayload
    >({
      query: (payload) => ({
        url: `/transactions/cashier/create_cashier_transaction/`,
        method: "POST",
        body: payload,
        timeout: SALE_TIMEOUT_MS,
      }),
      invalidatesTags: ["products"],
    }),

    /**
     * Mutation: Create cash fund
     * POST /api/transactions/cashier/create_cash_fund
     * Creates initial cash fund breakdown for cashier time record
     */
    createCashFund: builder.mutation<
      { success: boolean; data?: unknown; message?: string },
      // and how many of each bill and coin (DenominationCount)
      FromTerminal & { userId: number; branchId: number; img?: string }
    >({
      query: (payload) => ({
        url: `/transactions/cashier/create_cash_fund/`,
        method: "POST",
        body: payload,
        timeout: SHIFT_TIMEOUT_MS,
      }),
    }),

    /**
     * Mutation: Create time record (time-in, time-out, break, back from break)
     * POST /api/cashier/create_time_record
     * Creates time-in, time-out, break, or back-from-break record for a user
     * types: 1=IN, 2=OUT, 3=BREAK, 4=BACK_FROM_BREAK
     */
    createTimeRecord: builder.mutation<
      { success: boolean; data?: any; message?: string },
      FromTerminal & {
        branchId: number;
        userId: number;
        types: 1 | 2 | 3 | 4; // 1=IN, 2=OUT, 3=BREAK, 4=BACK_FROM_BREAK
        bHours?: number; // break duration in minutes (for break type)
        breakId?: number; // ID of the break record to update (for type 4)
        breakRef?: string; // or the clientRef it was started with
        img?: string; // base64 image data for break photo
      }
    >({
      query: (payload) => ({
        url: `/transactions/cashier/create_time_record/`,
        method: "POST",
        body: payload,
        timeout: SHIFT_TIMEOUT_MS,
      }),
    }),

    /**
     * Query: Get EOD details (shift summary)
     * GET /api/transactions/cashier/get_eod_details?branchId=1&cashierId=1
     * Returns cashier's shift summary for today
     */
    getEodDetails: builder.query<
      EodDetailsResponse,
      { branchId: number; cashierId: number }
    >({
      query: ({ branchId, cashierId }) => ({
        url: `/transactions/cashier/get_eod_details?branchId=${branchId}&cashierId=${cashierId}`,
        method: "GET",
        timeout: SHIFT_TIMEOUT_MS,
      }),
    }),

    /**
     * Mutation: Confirm EOD
     * POST /api/transactions/cashier/confirm_eod
     * Creates SalesReport and links all cashier purchases for today
     */
    confirmEod: builder.mutation<
      ConfirmEodResponse,
      FromTerminal & { branchId: number; cashierId: number }
    >({
      query: (payload) => ({
        url: `/transactions/cashier/confirm_eod/`,
        method: "POST",
        body: payload,
        timeout: 30_000,
      }),
    }),
  }),
});

// ---- EOD Types ----

export interface EodProductBreakdown {
  branch_prod__id: number;
  branch_prod__prod_name: string;
  total_qty: number;
  total_sales: number;
}

export interface EodDetailsResponse {
  success: boolean;
  data?: {
    init_cash_fund: number;
    total_sales: number;
    total_discount: number;
    total_cash_received: number;
    total_cashless_received: number;
    num_transactions: number;
    expected_cash: number;
    /** Cash given back for sales of earlier shifts */
    cash_refunds?: number;
    product_breakdown: EodProductBreakdown[];
    /** For End of Day without a connection. Not sent by older servers. */
    on_shift?: boolean;
    tracking_num?: string | null;
    total_cash?: number;
    total_gcash?: number;
    total_maya?: number;
    purchases?: EodPurchase[];
  };
  message?: string;
}

export interface EodPurchase {
  id: number;
  cashier: number;
  grand_total: string;
  invoice_num: string;
  vat_exempt_sales: string;
  total_items_discount: string;
  total_discount: string;
  completed_at: string;
}

export interface ConfirmEodResponse {
  success: boolean;
  data?: {
    sales_report_id: number;
    tracking_num: string;
    total_sales: number;
    total_cash: number;
    total_cashless: number;
    total_gcash: number;
    total_maya: number;
    total_discount: number;
    net_sales: number;
    init_cash_fund: number;
    cash_refunds?: number;
    purchases: EodPurchase[];
  };
  message?: string;
}

/**
 * Auto-generated hooks
 */
export const {
  useGetBranchProductsQuery,
  useGetCategoriesQuery,
  useCreateCashierTransactionMutation,
  useConfirmEodMutation,
} = transactionApi;
