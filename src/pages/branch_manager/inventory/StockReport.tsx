import { useState } from "react";
import DownloadCsv from "@/components/admin/table/DownloadCsv";
import FiltersBar from "@/components/admin/table/Filters";
import DataTable from "@/components/admin/table/Tables";
import TabsHeader from "@/components/admin/table/Tabs";
import { Pagination } from "@/components/ui/pagination";
import { Search } from "@/components/ui/search";
import { useReportBranch } from "@/context/ReportBranch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  stockApi,
  useGetStockReportQuery,
  type StockKind,
} from "@/store/api/Stock";
import { amount, signed } from "./format";

const columns = [
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
  { key: "beginning", label: "Beginning" },
  { key: "added", label: "Added" },
  { key: "sold", label: "Sold" },
  { key: "returned", label: "Refunds put back" },
  { key: "taken", label: "Taken out" },
  { key: "corrected", label: "Count difference" },
  { key: "ending", label: "Ending" },
];

/** Beginning, changes and ending of every counted item in a period */
export default function StockReport() {
  const { branchId } = useReportBranch();
  const [kind, setKind] = useState<StockKind>("product");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [dates, setDates] = useState<{
    start_date?: string;
    end_date?: string;
  }>({});
  const search = useDebouncedValue(searchQuery, 300);
  const filters = {
    bid: branchId,
    kind,
    search,
    ...(dates.start_date && { start_date: dates.start_date }),
    ...(dates.end_date && { end_date: dates.end_date }),
  };
  const { data, isFetching, isError } = useGetStockReportQuery({
    ...filters,
    page,
    pageSize,
  });
  const change = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const rows = (data?.results ?? []).map((r) => ({
    name: r.unit ? `${r.name} (${r.unit})` : r.name,
    category: r.category || "-",
    beginning: amount(r.beginning),
    added: amount(r.added),
    sold: amount(r.sold),
    returned: amount(r.returned),
    taken: amount(r.taken),
    corrected: (
      <span className={r.corrected < 0 ? "font-semibold text-red-600" : ""}>
        {signed(r.corrected)}
      </span>
    ),
    ending: <span className="font-semibold">{amount(r.ending)}</span>,
  }));

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">Inventory Report</h1>
      <p className="mb-4 text-sm text-gray-600">
        {dates.start_date || dates.end_date
          ? `${dates.start_date || "Today"} to ${dates.end_date || "today"}`
          : "Today"}
        . A minus in Count difference means fewer were on the shelf than the
        system had.
      </p>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <TabsHeader
          tabs={[
            { value: "product", label: "Products" },
            { value: "ingredient", label: "Ingredients" },
          ]}
          value={kind}
          onChange={(value: string) => change(() => setKind(value as StockKind))}
        />
        <div className="flex items-center gap-3">
          <DownloadCsv
            name="inventory"
            source={stockApi.endpoints.getStockReport}
            filters={filters}
            columns={[
              ["Name", (r) => r.name],
              ["Category", (r) => r.category],
              ["Unit", (r) => r.unit],
              ["Beginning", (r) => r.beginning],
              ["Added", (r) => r.added],
              ["Sold", (r) => r.sold],
              ["Refunds put back", (r) => r.returned],
              ["Taken out", (r) => r.taken],
              ["Count difference", (r) => r.corrected],
              ["Ending", (r) => r.ending],
            ]}
          />
          <Search
            placeholder="Search name"
            value={searchQuery}
            onChange={(e) => change(() => setSearchQuery(e.target.value))}
            onClear={() => change(() => setSearchQuery(""))}
            containerClassName="w-72"
          />
        </div>
      </div>
      <div className="mb-4">
        <FiltersBar
          showClientFilter={false}
          onFilterChange={(f) => change(() => setDates(f))}
        />
      </div>

      {isError && (
        <div className="mb-4 rounded-md bg-red-100 p-4 text-red-700">
          The report could not be loaded. Check the connection and try again.
        </div>
      )}
      <DataTable columns={columns} data={rows} />
      {!isError && rows.length === 0 && (
        <p className="py-8 text-center text-gray-500">
          {isFetching
            ? "Loading..."
            : "Nothing is counted yet. Start under Inventory, Stock."}
        </p>
      )}

      <Pagination
        currentPage={page}
        totalPages={Math.max(1, Math.ceil((data?.count ?? 0) / pageSize))}
        onPageChange={setPage}
        pageSize={pageSize}
        onPageSizeChange={(size: number) => change(() => setPageSize(size))}
        pageSizeOptions={[10, 20, 50, 100]}
        totalItems={data?.count ?? 0}
        showMore={false}
        onShowMore={() => {}}
        className="mt-6"
      />
    </div>
  );
}
