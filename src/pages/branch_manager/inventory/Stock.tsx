import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import DownloadCsv from "@/components/admin/table/DownloadCsv";
import DataTable from "@/components/admin/table/Tables";
import TabsHeader from "@/components/admin/table/Tabs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Search } from "@/components/ui/search";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useReportBranch } from "@/context/ReportBranch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  stockApi,
  useCountStockMutation,
  useGetStockQuery,
  type StockKind,
  type StockRow,
  type StockState,
} from "@/store/api/Stock";
import { amount, when } from "./format";
import StockDialog, { type StockAction } from "./StockDialogs";

const STATES: Record<StockState, [text: string, color: string]> = {
  negative: ["Below zero, count it", "bg-red-600 text-white"],
  zero: ["Out of stock", "bg-red-100 text-red-800"],
  low: ["Low", "bg-amber-100 text-amber-900"],
  ok: ["OK", "bg-green-100 text-green-800"],
  new: ["Not counted yet", "bg-gray-200 text-gray-700"],
};

const columns = [
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
  { key: "onHand", label: "In the system" },
  { key: "counted", label: "On the shelf" },
  { key: "level", label: "Warn at" },
  { key: "lastCount", label: "Last count" },
  { key: "status", label: "Status" },
  { key: "actions", label: "" },
];

const keyOf = (row: StockRow) => `${row.product ?? ""}/${row.item ?? ""}`;

interface Typed {
  row: StockRow;
  counted: string;
  /** When it was typed: what is sold after that still counts */
  at: string;
}

/** What a branch has, and what is really on the shelf */
export default function Stock() {
  const { branchId } = useReportBranch();
  const [kind, setKind] = useState<StockKind>("product");
  const [show, setShow] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [counting, setCounting] = useState(false);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [open, setOpen] = useState<{
    row: StockRow & { item: number };
    action: StockAction;
  } | null>(null);
  const search = useDebouncedValue(searchQuery, 300);

  const filters = { bid: branchId, kind, show, search };
  const { data, isFetching, isError } = useGetStockQuery({
    ...filters,
    page,
    pageSize,
  });
  const [countStock, { isLoading: isSaving }] = useCountStockMutation();
  const summary = data?.summary;
  const filled = Object.values(typed).filter((t) => t.counted.trim() !== "");

  const type = (row: StockRow, counted: string) =>
    setTyped((old) => ({
      ...old,
      [keyOf(row)]: { row, counted, at: new Date().toISOString() },
    }));

  const stopCounting = () => {
    setCounting(false);
    setTyped({});
  };

  const saveCounts = async () => {
    if (!filled.length) {
      toast.error("Fill in what you counted.");
      return;
    }
    const wrong = filled.find((t) => !(Number(t.counted) >= 0));
    if (wrong) {
      toast.error(`${wrong.row.name}: enter 0 or more.`);
      return;
    }
    try {
      const { older } = await countStock({
        branch: branchId,
        sentAt: new Date().toISOString(),
        counts: filled.map(({ row, counted, at }) => ({
          item: row.item,
          product: row.product,
          counted,
          at,
        })),
      }).unwrap();
      if (older.length) {
        toast.warning(
          `Not saved, someone else counted these after you: ${older.join(", ")}`,
          { duration: 10000 },
        );
      } else {
        toast.success(
          filled.length === 1 ? "1 count saved" : `${filled.length} counts saved`,
        );
      }
      stopCounting();
    } catch {
      // The message is already on the screen, and the numbers stay
    }
  };

  const change = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const rows = (data?.results ?? []).map((row) => {
    const [text, color] = STATES[row.state];
    const counted = row.item !== null && row.state !== "new";
    const act = (action: StockAction) =>
      setOpen({ row: row as StockRow & { item: number }, action });
    return {
      name: row.name,
      category: row.category || "-",
      onHand: (
        <span className={(row.on_hand ?? 1) < 0 ? "font-bold text-red-600" : ""}>
          {amount(row.on_hand)} {counted && row.unit}
        </span>
      ),
      counted: (
        <Input
          type="number"
          min="0"
          step="any"
          className="h-8 w-28 bg-white"
          aria-label={`Counted ${row.name}`}
          value={typed[keyOf(row)]?.counted ?? ""}
          onChange={(e) => type(row, e.target.value)}
        />
      ),
      level: amount(row.low_level),
      lastCount: when(row.counted_at),
      status: (
        <span
          className={`whitespace-nowrap rounded px-2 py-1 text-xs font-semibold ${color}`}
        >
          {text}
        </span>
      ),
      actions: counting ? null : counted ? (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => act("add")}>
            Add
          </Button>
          <Button size="sm" variant="outline" onClick={() => act("take")}>
            Take out
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" aria-label={`More ${row.name}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => act("history")}>
                History
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => act("level")}>
                Low stock warning
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => act("stop")}>
                Stop counting
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setCounting(true)}>
            Count
          </Button>
        </div>
      ),
    };
  });

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Stock</h1>
        <div className="flex gap-3">
          {counting ? (
            <>
              <Button variant="outline" onClick={stopCounting}>
                Cancel
              </Button>
              <Button
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={isSaving || !filled.length}
                onClick={saveCounts}
              >
                {isSaving ? "Saving..." : `Save counts (${filled.length})`}
              </Button>
            </>
          ) : (
            <>
              <DownloadCsv
                name="stock"
                source={stockApi.endpoints.getStock}
                filters={filters}
                columns={[
                  ["Name", (r) => r.name],
                  ["Category", (r) => r.category],
                  ["In the system", (r) => r.on_hand],
                  ["Unit", (r) => r.unit],
                  ["Warn at", (r) => r.low_level],
                  ["Last count", (r) => r.counted_at && when(r.counted_at)],
                  ["Status", (r) => STATES[r.state as StockState][0]],
                ]}
              />
              <Button
                className="bg-green-600 hover:bg-green-700 text-white"
                onClick={() => setCounting(true)}
              >
                Count stock
              </Button>
            </>
          )}
        </div>
      </div>

      {counting && (
        <p className="mb-4 rounded-md bg-blue-50 p-3 text-sm text-blue-900">
          Type what is really on the shelf. Leave an item empty to skip it.
          Selling can go on: what is sold after you typed a number is deducted
          from it.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <TabsHeader
            tabs={[
              { value: "product", label: "Products" },
              { value: "ingredient", label: "Ingredients" },
            ]}
            value={kind}
            onChange={(value: string) =>
              change(() => setKind(value as StockKind))
            }
          />
          <Select value={show} onValueChange={(v) => change(() => setShow(v))}>
            <SelectTrigger className="w-56 bg-white" aria-label="Show">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ({summary?.all ?? 0})</SelectItem>
              <SelectItem value="attention">
                Needs attention ({summary?.attention ?? 0})
              </SelectItem>
              <SelectItem value="new">
                Not counted yet ({summary?.new ?? 0})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Search
          placeholder="Search name"
          value={searchQuery}
          onChange={(e) => change(() => setSearchQuery(e.target.value))}
          onClear={() => change(() => setSearchQuery(""))}
          containerClassName="w-72"
        />
      </div>

      {isError && (
        <div className="mb-4 rounded-md bg-red-100 p-4 text-red-700">
          The stock could not be loaded. Check the connection and open this page
          again.
        </div>
      )}

      <DataTable
        columns={columns.filter((c) => c.key !== "counted" || counting)}
        data={rows}
      />
      {!isError && rows.length === 0 && (
        <p className="py-8 text-center text-gray-500">
          {isFetching
            ? "Loading..."
            : kind === "ingredient" && !summary?.all && !search
              ? "No ingredients yet. Add them under Inventory, Recipes."
              : "Nothing here"}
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

      {open && (
        <StockDialog
          key={`${open.row.item} ${open.action}`}
          branch={branchId}
          {...open}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
