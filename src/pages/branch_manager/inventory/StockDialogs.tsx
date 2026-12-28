import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import DataTable from "@/components/admin/table/Tables";
import { Pagination } from "@/components/ui/pagination";
import {
  useGetStockMovementsQuery,
  useMoveStockMutation,
  useUpdateStockMutation,
  type StockRow,
} from "@/store/api/Stock";
import { amount, signed, when } from "./format";

export type StockAction = "add" | "take" | "level" | "stop" | "history";

interface StockDialogProps {
  branch: number;
  row: StockRow & { item: number };
  action: StockAction;
  onClose: () => void;
}

const TITLES: Record<StockAction, string> = {
  add: "Add stock",
  take: "Take out stock",
  level: "Low stock warning",
  stop: "Stop counting",
  history: "Stock history",
};

/** One window for everything that can be done with a counted item */
export default function StockDialog(props: StockDialogProps) {
  const { row, action, onClose } = props;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={
          action === "history"
            ? "sm:max-w-4xl max-h-[90vh] overflow-y-auto"
            : "sm:max-w-md"
        }
      >
        <DialogHeader>
          <DialogTitle>
            {TITLES[action]}: {row.name}
          </DialogTitle>
          <DialogDescription>
            The system has {[amount(row.on_hand), row.unit].join(" ").trim()},
            last counted {when(row.counted_at)}.
          </DialogDescription>
        </DialogHeader>
        {action === "history" ? (
          <History {...props} />
        ) : action === "add" || action === "take" ? (
          <MoveForm {...props} action={action} />
        ) : action === "level" ? (
          <LevelForm {...props} />
        ) : (
          <StopForm {...props} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Form({
  children,
  button,
  busy,
  onSubmit,
  onClose,
}: {
  children: ReactNode;
  button: string;
  busy: boolean;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) onSubmit();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      {children}
      <div className="flex gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={busy}
          className="flex-1 bg-green-600 hover:bg-green-700 text-white"
        >
          {busy ? "Saving..." : button}
        </Button>
      </div>
    </form>
  );
}

function MoveForm({
  branch,
  row,
  action,
  onClose,
}: StockDialogProps & { action: "add" | "take" }) {
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  // The same for every try, so a lost answer never adds it twice
  const [clientRef] = useState(() => crypto.randomUUID());
  const [move, { isLoading }] = useMoveStockMutation();
  const save = async () => {
    if (!(Number(qty) > 0)) {
      toast.error("Enter a quantity of more than 0.");
      return;
    }
    if (action === "take" && !note.trim()) {
      toast.error("Say why it is taken out, like expired or spoiled.");
      return;
    }
    try {
      const { on_hand } = await move({
        branch,
        item: row.item,
        kind: action,
        qty,
        note,
        clientRef,
      }).unwrap();
      toast.success(`${row.name}: now ${amount(on_hand)} ${row.unit}`);
      onClose();
    } catch {
      // The message is already on the screen
    }
  };
  return (
    <Form
      button={action === "add" ? "Add" : "Take out"}
      busy={isLoading}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="grid gap-1">
        <Label htmlFor="stock-qty">
          {action === "add" ? "How many came in" : "How many"}{" "}
          {row.unit && `(${row.unit})`}
        </Label>
        <Input
          id="stock-qty"
          type="number"
          min="0"
          step="any"
          autoFocus
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="stock-note">
          {action === "add" ? "Note, such as the supplier (optional)" : "Reason"}
        </Label>
        <Input
          id="stock-note"
          maxLength={255}
          placeholder={action === "take" ? "Expired, spoiled, staff meal" : ""}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Form>
  );
}

function LevelForm({ branch, row, onClose }: StockDialogProps) {
  const [level, setLevel] = useState(String(row.low_level ?? ""));
  const [update, { isLoading }] = useUpdateStockMutation();
  const save = async () => {
    try {
      await update({ branch, item: row.item, low_level: level }).unwrap();
      toast.success("Warning level saved.");
      onClose();
    } catch {
      // The message is already on the screen
    }
  };
  return (
    <Form button="Save" busy={isLoading} onSubmit={save} onClose={onClose}>
      <div className="grid gap-1">
        <Label htmlFor="stock-level">
          Warn when this many or fewer are left {row.unit && `(${row.unit})`}
        </Label>
        <Input
          id="stock-level"
          type="number"
          min="0"
          step="any"
          autoFocus
          placeholder="Only warn at zero"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        />
      </div>
    </Form>
  );
}

function StopForm({ branch, row, onClose }: StockDialogProps) {
  const [update, { isLoading }] = useUpdateStockMutation();
  const save = async () => {
    try {
      await update({ branch, item: row.item, stop: true }).unwrap();
      toast.success(`${row.name} is not counted in this branch any more.`);
      onClose();
    } catch {
      // The message is already on the screen
    }
  };
  return (
    <Form
      button="Stop counting"
      busy={isLoading}
      onSubmit={save}
      onClose={onClose}
    >
      <p className="text-sm">
        Sales will not be deducted in this branch any more, and the cashier gets
        no warning. The history stays. Count it again to start over.
      </p>
    </Form>
  );
}

const historyColumns = [
  { key: "at", label: "When" },
  { key: "what", label: "What" },
  { key: "qty", label: "Change" },
  { key: "balance", label: "Left" },
  { key: "by", label: "By" },
  { key: "note", label: "Note" },
];

function History({ branch, row }: StockDialogProps) {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const { data, isFetching, isError } = useGetStockMovementsQuery({
    bid: branch,
    item: row.item,
    page,
    pageSize,
  });
  const rows = (data?.results ?? []).map((m) => ({
    at: when(m.at),
    what:
      m.counted !== null
        ? `Counted ${amount(m.counted)}`
        : [m.kind_name, m.invoice].filter(Boolean).join(" "),
    qty: m.covered ? "0" : signed(m.qty),
    balance: amount(m.balance),
    by: m.by || (m.invoice ? "Sale" : "-"),
    note: m.covered
      ? `${amount(-m.qty)} sold offline before the last count, so already counted`
      : m.note,
  }));
  return (
    <div>
      {isError ? (
        <p className="py-6 text-center text-red-600">
          The history could not be loaded. Check the connection and try again.
        </p>
      ) : isFetching && !data ? (
        <p className="py-6 text-center text-gray-500">Loading...</p>
      ) : (
        <DataTable columns={historyColumns} data={rows} />
      )}
      <Pagination
        currentPage={page}
        totalPages={Math.max(1, Math.ceil((data?.count ?? 0) / pageSize))}
        onPageChange={setPage}
        pageSize={pageSize}
        onPageSizeChange={() => {}}
        pageSizeOptions={[10]}
        totalItems={data?.count ?? 0}
        showMore={false}
        onShowMore={() => {}}
        className="mt-4"
      />
    </div>
  );
}
