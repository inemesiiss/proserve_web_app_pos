import { createApi } from "@reduxjs/toolkit/query/react";
import { adminBaseQuery } from "./baseQueryWithReauth";

export const adminApi = createApi({
  reducerPath: "adminApi",
  baseQuery: adminBaseQuery,
  tagTypes: ["admin"],
  endpoints: (builder) => ({
    ///api/adminpos/region_list
    getRegion: builder.query({
      query: () => {
        return {
          url: `/adminpos/region_list`,
          method: "GET",
        };
      },
    }),
    ///api/adminpos/<region_id>/province_list
    getProvince: builder.query({
      query: (id) => {
        return {
          url: `/adminpos/${id}/province_list`,
          method: "GET",
        };
      },
    }),
    ///api/adminpos/<province_id>/city_list
    getCity: builder.query({
      query: (id) => {
        return {
          url: `/adminpos/${id}/city_list`,
          method: "GET",
        };
      },
    }),
    ///api/adminpos/<city_id>/barangay_list
    getBarangay: builder.query({
      query: (id) => {
        return {
          url: `/adminpos/${id}/barangay_list`,
          method: "GET",
        };
      },
    }),
    ///api/adminpos/get_client
    getClients: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_client`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_all_client
    getClientsList: builder.query({
      query: ({ search, id, type, page, pageSize }) => {
        return {
          url: `/adminpos/get_all_client?search=${encodeURIComponent(search)}&id=${id}&type=${type}&page=${page}&pageSize=${pageSize}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_subscription
    getSubscription: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_subscription`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_client
    addAccount: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_client/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/up_client
    upAccount: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_client/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/add_branch
    addBranch: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_branch/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/add_branch_template
    addBranchTemplate: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_branch_template/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_branch
    getBranchList: builder.query({
      query: ({ search, id, type, page, pageSize }) => {
        return {
          url: `/adminpos/get_branch?search=${encodeURIComponent(search)}&id=${id}&type=${type}&page=${page}&pageSize=${pageSize}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/up_branch
    upBranch: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_branch/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_all_branch
    getAllBranch: builder.query({
      // own: only the branches this user manages, not all of the company
      query: ({ cid, own }) => {
        return {
          url: `/adminpos/get_all_branch?cid=${cid}${own ? "&own=1" : ""}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_terminal
    addTerminal: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_terminal/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_terminal
    getTerminal: builder.query({
      query: ({ search, id, bid, page, pageSize }) => {
        return {
          url: `/adminpos/get_terminal?search=${encodeURIComponent(search)}&id=${id}&page=${page}&pageSize=${pageSize}&bid=${bid}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/up_terminal
    upTerminal: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_terminal/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/add_user
    addUser: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_user/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_profile
    getProfile: builder.query({
      query: ({ type }) => {
        return {
          url: `/adminpos/get_profile?type=${type}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_users
    getUsers: builder.query({
      query: ({ search, id, bid, page, pageSize }) => {
        return {
          url: `/adminpos/get_users?search=${encodeURIComponent(search)}&id=${id}&page=${page}&pageSize=${pageSize}&bid=${bid}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/up_user
    upUser: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_user/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_categories
    getCategories: builder.query({
      query: ({ search, id, page, pageSize }) => {
        return {
          url: `/adminpos/get_categories?search=${encodeURIComponent(search)}&id=${id}&page=${page}&pageSize=${pageSize}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_category
    addCategory: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_category/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/up_category
    upCategory: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_category/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_all_categ
    getAllCategories: builder.query({
      query: ({ id }) => {
        return {
          url: `/adminpos/get_all_categ?id=${id}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    //add_client_product
    addClientProduct: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_client_product/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_products
    getProducts: builder.query({
      query: ({ id, page, pageSize, search }) => {
        return {
          url: `/adminpos/get_products?id=${id}&page=${page}&pageSize=${pageSize}&search=${encodeURIComponent(search)}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/up_client_product
    upClientProduct: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_client_product/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    //get_all_products
    getAllProducts: builder.query({
      query: ({ id }) => {
        return {
          url: `/adminpos/get_all_products?id=${id}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    //get_all_products_comp
    getAllProductsComp: builder.query({
      query: ({ id }) => {
        return {
          url: `/adminpos/get_all_products_comp?id=${id}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_branch_user
    addBranchUser: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_branch_user/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/up_branch_user
    upBranchUser: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_branch_user/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_branch_users
    getBranchUsers: builder.query({
      query: ({ search, id, bid, page, pageSize }) => {
        return {
          url: `/adminpos/get_branch_users?search=${encodeURIComponent(search)}&id=${id}&page=${page}&pageSize=${pageSize}&bid=${bid}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    //add_composition
    addComposition: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_composition/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/up_composition
    upComposition: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/up_composition/`,
          method: "PUT",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_products_comp
    getProductsComp: builder.query({
      query: ({ id, page, pageSize, search }) => {
        return {
          url: `/adminpos/get_products_comp?id=${id}&page=${page}&pageSize=${pageSize}&search=${encodeURIComponent(search)}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    //get_client_excel
    getClientExcel: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_client_excel`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    // /api/adminpos/get_address_excel
    getAddressExcel: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_address_excel`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_branch_excel
    getBranchExcel: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_branch_excel`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    // /api/adminpos/get_category_excel
    getCategoryExcel: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_category_excel`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_client_product_template
    addClientProductTemplate: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_client_product_template/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/add_category_template
    addCategoryTemplate: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_category_template/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    //get_client_details
    getClientDetails: builder.query({
      query: (id) => {
        return {
          url: `/adminpos/${id}/get_client_details`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_client_receipt
    addClientReceipt: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_client_receipt/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/get_receipt_footer
    getReceiptFooter: builder.query({
      query: () => {
        return {
          url: `/adminpos/get_receipt_footer`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_receipt_client
    getReceiptClient: builder.query({
      query: ({ id, count }) => {
        return {
          url: `/adminpos/get_receipt_client?id=${id}&count=${count}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/get_receipt_branch
    getReceiptBranch: builder.query({
      query: ({ id, count }) => {
        return {
          url: `/adminpos/get_receipt_branch?id=${id}&count=${count}`,
          method: "GET",
        };
      },
      providesTags: ["admin"],
    }),
    ///api/adminpos/add_branch_receipt
    addBranchReceipt: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/add_branch_receipt/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
    ///api/adminpos/act_account
    activateAccount: builder.mutation({
      query: (formBody) => {
        return {
          url: `/adminpos/act_account/`,
          method: "POST",
          body: formBody,
        };
      },
      invalidatesTags: ["admin"],
    }),
  }),
});

export const {
  useGetBarangayQuery,
  useGetCityQuery,
  useGetProvinceQuery,
  useGetRegionQuery,
  useGetClientsQuery,
  useGetClientsListQuery,
  useGetSubscriptionQuery,
  useAddAccountMutation,
  useUpAccountMutation,
  useAddBranchMutation,
  useGetBranchListQuery,
  useUpBranchMutation,
  useGetAllBranchQuery,
  useAddTerminalMutation,
  useGetTerminalQuery,
  useUpTerminalMutation,
  useAddUserMutation,
  useGetProfileQuery,
  useGetUsersQuery,
  useUpUserMutation,
  useGetCategoriesQuery,
  useAddCategoryMutation,
  useUpCategoryMutation,
  useGetAllCategoriesQuery,
  useAddClientProductMutation,
  useGetProductsQuery,
  useUpClientProductMutation,
  useGetAllProductsQuery,
  useGetAllProductsCompQuery,
  useAddBranchUserMutation,
  useUpBranchUserMutation,
  useGetBranchUsersQuery,
  useAddCompositionMutation,
  useUpCompositionMutation,
  useGetProductsCompQuery,
  useGetClientExcelQuery,
  useGetAddressExcelQuery,
  useAddBranchTemplateMutation,
  useGetBranchExcelQuery,
  useGetCategoryExcelQuery,
  useAddClientProductTemplateMutation,
  useAddCategoryTemplateMutation,
  useGetClientDetailsQuery,
  useAddClientReceiptMutation,
  useGetReceiptFooterQuery,
  useGetReceiptClientQuery,
  useGetReceiptBranchQuery,
  useAddBranchReceiptMutation,
  useActivateAccountMutation,
} = adminApi;
