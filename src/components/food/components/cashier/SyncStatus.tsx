import { useState } from "react";
import { AlertTriangle, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  dismissReviewedSale,
  refreshCatalog,
  sendReviewedSale,
  syncSales,
  usePos,
  type UnsentEvent,
  type UnsentSale,
} from "@/services/posSync";
import { formatCurrency } from "@/function/reusables/reuseables";

const when = (value: string | number) =>
  new Date(value).toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const EVENT_NAMES: Record<UnsentEvent["kind"], string> = {
  open: "Cash fund",
  break_start: "Break started",
  break_end: "Break ended",
  close: "End of Day",
};

export default function SyncStatus() {
  const online = usePos((s) => s.online);
  const catalog = usePos((s) => s.catalog);
  const checkedAt = usePos((s) => s.checkedAt);
  const refreshing = usePos((s) => s.refreshing);
  const error = usePos((s) => s.catalogError);
  const unsent = usePos((s) => s.unsent);
  const events = usePos((s) => s.unsentEvents);
  const [busy, setBusy] = useState(false);

  const waiting = unsent.filter((s) => !s.needsReview);
  const review = unsent.filter((s) => s.needsReview);
  const offline = online === false;
  const pricesFrom = checkedAt ?? catalog?.updatedAt;

  const refresh = async () => {
    const ok = await refreshCatalog();
    if (ok) {
      toast.success("Products and prices are up to date");
      await syncSales(true);
    } else {
      toast.error("Could not refresh", {
        description: catalog
          ? "The POS keeps using the last saved products."
          : "Check the internet connection.",
      });
    }
  };

  const review1 = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } catch {
      toast.error("Not sent. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const row = (sale: UnsentSale) => (
    <li key={sale.id} className="py-2 text-sm">
      <div className="flex justify-between gap-3">
        <span className="text-gray-600">
          {when(sale.soldAt)} {sale.invoice}
        </span>
        <span className="font-semibold">{formatCurrency(sale.total)}</span>
      </div>
      {sale.error && <p className="text-xs text-red-600">{sale.error}</p>}
      {sale.needsReview && (
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || offline}
            onClick={() => review1(() => sendReviewedSale(sale.id))}
          >
            Not in reports, send it
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => review1(() => dismissReviewedSale(sale.id))}
          >
            Already in reports
          </Button>
        </div>
      )}
    </li>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          aria-label="Connection and sync status"
          className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold whitespace-nowrap ${
            offline
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : "border-green-200 bg-green-50 text-green-800"
          }`}
        >
          {offline ? <WifiOff size={18} /> : <Wifi size={18} />}
          {offline ? "Offline" : online ? "Online" : "Connecting"}
          {waiting.length > 0 && (
            <span>
              {waiting.length} {waiting.length === 1 ? "sale" : "sales"} to send
            </span>
          )}
          {waiting.length === 0 && events.length > 0 && (
            <span>{events.length} to send</span>
          )}
          {(review.length > 0 || events.some((e) => e.error)) && <AlertTriangle size={16} />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="z-[60] max-h-[70vh] w-96 overflow-y-auto"
      >
        <p className="font-semibold">
          {offline ? "Working offline" : "Connected"}
        </p>
        <p className="mt-1 text-sm text-gray-600">
          {offline
            ? "You can keep selling. Sales are saved on this terminal and sent when the connection returns."
            : "Price changes appear here on their own."}
        </p>
        <p className="mt-2 text-sm text-gray-600">
          {catalog
            ? `${catalog.products.length} products, checked ${when(pricesFrom!)}`
            : "No products saved on this terminal yet"}
        </p>
        {error && !offline && (
          <p className="mt-1 text-sm text-red-600">{error}</p>
        )}
        <Button className="mt-3 w-full" onClick={refresh} disabled={refreshing}>
          <RefreshCw className={refreshing ? "animate-spin" : ""} />
          {refreshing ? "Refreshing" : "Refresh products and prices"}
        </Button>

        {waiting.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">
              Waiting to be sent ({waiting.length})
            </h3>
            <ul className="divide-y">{waiting.map(row)}</ul>
          </>
        )}
        {events.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">
              Shifts and breaks waiting ({events.length})
            </h3>
            <ul className="divide-y">
              {events.map((e) => (
                <li key={e.ref} className="py-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">
                      {when(e.at)} {e.cashierName}
                    </span>
                    <span className="font-semibold">{EVENT_NAMES[e.kind]}</span>
                  </div>
                  {e.error && <p className="text-xs text-red-600">{e.error}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
        {review.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">
              Old offline sales to check ({review.length})
            </h3>
            <p className="text-xs text-gray-600">
              Saved by an earlier version of the app and never sent. Look for
              each one in the sales report first, so it is not counted twice.
            </p>
            <ul className="divide-y">{review.map(row)}</ul>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
