import { useReportBranch } from "@/context/ReportBranch";
import { useState } from "react";
import FiltersBar from "@/components/admin/table/Filters";
import DataTable from "@/components/admin/table/Tables";
import { Search } from "@/components/ui/search";
import { Pagination } from "@/components/ui/pagination";
import { formatCurrency } from "@/function/reusables/reuseables";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useGetProductSalesQuery } from "@/store/api/Reports";

const columns = [
  { key: "category", label: "Category" },
  { key: "name", label: "Product Name" },
  { key: "qty", label: "Qty Sold" },
  { key: "amount", label: "Sales" },
  { key: "branch", label: "Branch" },
];

/** What each product sold, without refunded and voided items */
function ProductMixReport() {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [dates, setDates] = useState<{
    start_date?: string;
    end_date?: string;
  }>({});
  const search = useDebouncedValue(searchQuery, 300);
  const { branchId } = useReportBranch();

  const { data, isFetching, isError } = useGetProductSalesQuery(
    {
      bid: branchId,
      page: currentPage,
      page_size: pageSize,
      ...(search && { search }),
      ...(dates.start_date && { start_date: dates.start_date }),
      ...(dates.end_date && { end_date: dates.end_date }),
    },
    { skip: !branchId },
  );
  const totalItems = data?.count ?? 0;
  const rows = (data?.results ?? []).map((row) => ({
    category: row.category || "-",
    name: row.name || "Deleted product",
    qty: Number(row.total_qty).toLocaleString("en-PH"),
    amount: formatCurrency(Number(row.total_sales)),
    branch: row.branch,
  }));

  const changeSearch = (text: string) => {
    setSearchQuery(text);
    setCurrentPage(1);
  };

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-4">Product Report</h1>

      <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
        <FiltersBar
          showClientFilter={false}
          onFilterChange={(filters) => {
            setDates(filters);
            setCurrentPage(1);
          }}
        />
        <Search
          placeholder="Search product"
          value={searchQuery}
          onChange={(e) => changeSearch(e.target.value)}
          onClear={() => changeSearch("")}
          containerClassName="w-72"
        />
      </div>

      {isError && (
        <div className="mb-4 p-4 bg-red-100 text-red-700 rounded-md">
          The report could not be loaded. Check the connection and try again.
        </div>
      )}

      <DataTable columns={columns} data={rows} />
      {!isError && rows.length === 0 && (
        <p className="py-8 text-center text-gray-500">
          {isFetching
            ? "Loading..."
            : branchId
              ? "No products sold in this period"
              : "This login has no branch"}
        </p>
      )}

      <Pagination
        currentPage={currentPage}
        totalPages={Math.max(1, Math.ceil(totalItems / pageSize))}
        onPageChange={setCurrentPage}
        pageSize={pageSize}
        onPageSizeChange={(size: number) => {
          setPageSize(size);
          setCurrentPage(1);
        }}
        pageSizeOptions={[10, 20, 50, 100]}
        totalItems={totalItems}
        showMore={false}
        onShowMore={() => {}}
        className="mt-6"
      />
    </div>
  );
}

export default ProductMixReport;
