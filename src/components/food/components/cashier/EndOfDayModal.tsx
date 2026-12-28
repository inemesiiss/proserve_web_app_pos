import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Printer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  listPrinters,
  printReceipt as sendToPrinter,
  receiptPrinterName,
} from "@/services/printer";
import {
  isConnectionError,
  refreshCatalog,
  syncSales,
  unsentSales,
  type UnsentSale,
} from "@/services/posSync";
import ManagerPasscodeModal from "@/components/food/modals/security/ManagerPasscodeModal";
import { formatCurrency } from "@/function/reusables/reuseables";
import { endShiftOffline, shiftEnded } from "@/services/shift";
import { userShiftEvents } from "@/services/shiftEvents";
import {
  fetchShift,
  localReport,
  type ClosedShift,
  type ShiftSummary,
} from "@/services/shiftReport";
import {
  useConfirmEodMutation,
  type EodPurchase,
} from "@/store/api/Transaction";
import { getCashierSession } from "@/utils/cashierSession";
import { useDeviceSettings } from "@/hooks/useDeviceSettings";
import dayjs from "dayjs";

interface EndOfDayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function EndOfDayModal({
  isOpen,
  onClose,
  onConfirm,
}: EndOfDayModalProps) {
  const [step, setStep] = useState<
    | "confirm"
    | "loading"
    | "refused"
    | "summary"
    | "confirming"
    | "printing"
    | "success"
    | "error"
  >("confirm");
  const [printError, setPrintError] = useState<string | null>(null);
  // Sales the server does not take. A manager may close the shift without.
  const [refused, setRefused] = useState<UnsentSale[]>([]);
  const [askManager, setAskManager] = useState(false);

  // EOD data from APIs
  const [eodDetails, setEodDetails] = useState<ShiftSummary | null>(null);
  // Set once the shift has ended. After that only printing can go wrong.
  const [eodConfirmData, setEodConfirmData] = useState<ClosedShift | null>(
    null,
  );
  // The figures come from this terminal, because the server is not reached
  const [offline, setOffline] = useState(false);
  const [unsentCount, setUnsentCount] = useState(0);
  const [endedElsewhere, setEndedElsewhere] = useState(false);
  /** The same End of Day, however often it is sent */
  const refRef = useRef("");

  const branchId = parseInt(localStorage.getItem("branch") || "0", 10);
  const cashierSession = getCashierSession();
  const { settings: deviceSettings } = useDeviceSettings();

  // API hooks
  const [confirmEod] = useConfirmEodMutation();

  // Reset on open
  useEffect(() => {
    if (isOpen) {
      setStep("confirm");
      setPrintError(null);
      setRefused([]);
      setAskManager(false);
      setOffline(false);
      setUnsentCount(0);
      setEndedElsewhere(false);
      refRef.current = crypto.randomUUID();
      setEodDetails(null);
      setEodConfirmData(null);
    }
  }, [isOpen]);

  const showLocalSummary = async (cashierId: number, unsent: number) => {
    const report = await localReport(branchId, cashierId);
    if (!report) {
      setPrintError(
        "There is no connection, and this terminal does not have the figures of this shift yet. Connect to the internet once, then end the shift.",
      );
      setStep("error");
      return;
    }
    setOffline(true);
    setUnsentCount(unsent);
    setEodDetails(report.summary);
    setStep("summary");
  };

  // Step 1 -> Step 2: User clicks "Yes, End Shift" -> show the shift summary
  const handleConfirmEndShift = async (withoutRefused = false) => {
    if (!branchId || !cashierSession?.cashierId) {
      setPrintError("Missing branch or cashier information.");
      setStep("error");
      return;
    }
    const { cashierId } = cashierSession;

    setStep("loading");
    try {
      // The connection may be back already. Then the server makes the report,
      // and every sale has to be there first.
      const online = await refreshCatalog();
      await syncSales(true);
      const unsent = await unsentSales();
      const events = await userShiftEvents(branchId, cashierId);
      if (!online || unsent.waiting > 0 || events.length > 0) {
        await showLocalSummary(
          cashierId,
          unsent.waiting + unsent.refused.length,
        );
        return;
      }
      setRefused(unsent.refused);
      if (unsent.refused.length > 0 && !withoutRefused) {
        setStep("refused");
        return;
      }
      const result = await fetchShift(branchId, cashierId);
      if (result.success && result.data?.on_shift === false) {
        setEndedElsewhere(true);
        setPrintError(
          "This shift was already ended, maybe on another terminal. You can find it in the sales report.",
        );
        setStep("error");
      } else if (result.success && result.data) {
        setEodDetails(result.data);
        setStep("summary");
      } else {
        setPrintError(result.message || "Failed to load EOD details.");
        setStep("error");
      }
    } catch (err: any) {
      if (isConnectionError(err)) {
        const { waiting, refused } = await unsentSales();
        await showLocalSummary(cashierId, waiting + refused.length);
        return;
      }
      console.error("EOD details error:", err);
      setPrintError(
        err?.data?.message || err?.message || "Failed to load EOD details.",
      );
      setStep("error");
    }
  };

  /** Written to this terminal, sent when the connection returns. */
  const endOnThisTerminal = async (
    cashierId: number,
    cashierName: string,
    at: string,
  ) => {
    const report = await localReport(branchId, cashierId);
    if (!report) throw new Error("The figures of this shift are missing.");
    const { waiting, refused } = await unsentSales();
    await endShiftOffline(
      { branchId, userId: cashierId, cashierName },
      refRef.current,
      at,
      report.closed.total_sales,
    );
    setOffline(true);
    setUnsentCount(waiting + refused.length);
    setEodConfirmData(report.closed);
    await printReceipt(report.closed, true, waiting + refused.length);
  };

  // Step 2 -> Step 3: User clicks "Confirm & Print" -> end the shift
  const handleConfirmAndPrint = async () => {
    if (!branchId || !cashierSession?.cashierId) {
      setPrintError("Missing branch or cashier information.");
      setStep("error");
      return;
    }
    const { cashierId, cashierFullname } = cashierSession;
    const at = new Date().toISOString();

    setStep("confirming");
    try {
      if (offline) {
        await endOnThisTerminal(cashierId, cashierFullname, at);
        return;
      }
      let result;
      try {
        result = await confirmEod({
          branchId,
          cashierId,
          clientRef: refRef.current,
          at,
          sentAt: at,
        }).unwrap();
      } catch (err) {
        if (!isConnectionError(err)) throw err;
        // Maybe the server has it, maybe not. Sent again it counts once.
        await endOnThisTerminal(cashierId, cashierFullname, at);
        return;
      }

      if (result.success && result.data) {
        setEodConfirmData(result.data);
        await shiftEnded({
          branchId,
          userId: cashierId,
          cashierName: cashierFullname,
        }).catch(console.error);
        await printReceipt(result.data, false, 0);
      } else {
        setPrintError(result.message || "No transactions found for EOD.");
        setStep("error");
      }
    } catch (err: any) {
      console.error("EOD confirm error:", err);
      setPrintError(
        err?.data?.message || err?.message || "Failed to confirm EOD.",
      );
      setStep("error");
    }
  };

  const LINE_WIDTH = 48; // 80mm thermal printer

  function centerText(text: string, width: number = LINE_WIDTH) {
    const spaces = Math.floor((width - text.length) / 2);
    return " ".repeat(Math.max(0, spaces)) + text;
  }

  // Safe number formatter - handles undefined, null, NaN
  function safeNum(val: unknown): number {
    if (val === undefined || val === null) return 0;
    const n = typeof val === "string" ? parseFloat(val) : Number(val);
    return isNaN(n) ? 0 : n;
  }

  function formatPeso(val: number): string {
    return val.toFixed(2);
  }

  const generateEndOfDayReceipt = (
    data: ClosedShift,
    isOffline: boolean,
    unsent: number,
  ): string => {
    let branchName = "";
    try {
      const format = JSON.parse(localStorage.getItem("receipt_format") || "{}");
      branchName = format?.b_name || "";
    } catch {
      // The report is right without the name
    }
    const cashierName = cashierSession?.cashierFullname || "";
    const dateNow = dayjs().format("MMMM DD, YYYY");
    const dateTimeNow = dayjs().format("MM/DD/YYYY hh:mm:ss A");

    // Title
    let receipt = "\n";
    receipt += centerText("END OF DAY REPORT") + "\n\n";

    // Separator
    receipt += "-".repeat(LINE_WIDTH) + "\n\n";

    // Header Info
    receipt += ` Name of Branch : ${branchName}\n`;
    receipt += ` Reported Date  : ${dateNow}\n`;
    receipt += ` Report No.     : ${data.tracking_num}\n`;
    receipt += ` Cashier Name   : ${cashierName}\n\n`;

    // Table Header
    // Exactly LINE_WIDTH wide, or the printer breaks every row in two:
    // time(11) invoice(9) and three amounts(8), with a space between them
    const sep = "-".repeat(LINE_WIDTH);
    const tableRow = (first: string, ...amounts: string[]) =>
      [first.padEnd(21), ...amounts.map((a) => a.padStart(8))].join(" ") + "\n";
    receipt += sep + "\n";
    receipt += tableRow("Date  Time  OR #", "Disc", "VAT-Ex", "Total");
    receipt += sep + "\n";

    let totalDiscount = 0;
    let totalVATExempt = 0;
    let totalGrand = 0;
    const purchases = data.purchases || [];

    purchases.forEach((t: EodPurchase) => {
      const dateStr = dayjs(t.completed_at).format("MM/DD HH:mm");
      // Terminal and number. The branch is at the top of the report.
      const orNum = (t.invoice_num || "N/A").slice(-9);
      const disc = safeNum(t.total_items_discount);
      const vatEx = safeNum(t.vat_exempt_sales);
      const grand = safeNum(t.grand_total);

      totalDiscount += disc;
      totalVATExempt += vatEx;
      totalGrand += grand;

      receipt += tableRow(
        `${dateStr} ${orNum}`,
        formatPeso(disc),
        formatPeso(vatEx),
        formatPeso(grand),
      );
    });

    receipt += sep + "\n";

    // Totals Row
    receipt +=
      tableRow(
        "Total",
        formatPeso(totalDiscount),
        formatPeso(totalVATExempt),
        formatPeso(totalGrand),
      ) + "\n";

    receipt += "=".repeat(LINE_WIDTH) + "\n\n";

    // Sales Summary
    receipt += ` Total Transactions: ${purchases.length}\n`;
    receipt += ` Total Sales:        ${formatPeso(safeNum(data.total_sales))}\n`;
    receipt += ` Total Cash:         ${formatPeso(safeNum(data.total_cash))}\n`;
    receipt += ` Total Cashless:     ${formatPeso(safeNum(data.total_cashless))}\n`;
    receipt += `   GCash:            ${formatPeso(safeNum(data.total_gcash))}\n`;
    receipt += `   Maya:             ${formatPeso(safeNum(data.total_maya))}\n`;
    receipt += ` Total Discount:     ${formatPeso(safeNum(data.total_discount))}\n`;
    receipt += ` Net Sales:          ${formatPeso(safeNum(data.net_sales))}\n`;
    receipt += ` Init Cash Fund:     ${formatPeso(safeNum(data.init_cash_fund))}\n`;
    const cashRefunds = safeNum(data.cash_refunds);
    if (cashRefunds > 0) {
      // Not in the sales above: those were sales of earlier shifts
      receipt += ` Refunds Paid:       -${formatPeso(cashRefunds)}\n`;
    }
    receipt += ` Cash in Drawer:     ${formatPeso(safeNum(data.init_cash_fund) + safeNum(data.total_cash) - cashRefunds)}\n\n`;
    if (isOffline) {
      receipt += " MADE WITHOUT A CONNECTION\n";
      receipt += " Figures of this terminal. The server gets\n";
      receipt += " this report when the connection returns.\n";
      if (unsent > 0) receipt += ` Sales still to be sent: ${unsent}\n`;
      receipt += "\n";
    } else if (refused.length > 0) {
      const total = refused.reduce((sum, s) => sum + s.total, 0);
      receipt += ` NOT INCLUDED: ${refused.length} sale(s), ${formatPeso(total)}\n`;
      receipt += " The server did not take them yet.\n\n";
    }

    receipt += "=".repeat(LINE_WIDTH) + "\n\n";

    // Footer
    receipt += centerText(`Printed: ${dateTimeNow}`) + "\n\n";

    receipt += " Cashier: ______________________\n";
    receipt += " Manager: ______________________\n\n";

    receipt += centerText("--- End of Report ---") + "\n\n";

    return receipt;
  };

  const printReceipt = async (
    data: ClosedShift,
    isOffline: boolean,
    unsent: number,
  ) => {
    setStep("printing");
    try {
      const receipt = generateEndOfDayReceipt(data, isOffline, unsent);
      const printerName = receiptPrinterName(deviceSettings.receiptPrinter);

      if (!printerName) {
        setPrintError(
          "No receipt printer is chosen yet. Choose one in Device Settings.",
        );
        setStep("error");
        return;
      }

      const printers = await listPrinters();

      if (!printers || printers.length === 0) {
        setPrintError(
          "No printer detected. Please connect a printer and try again.",
        );
        setStep("error");
        return;
      }

      if (!printers.includes(printerName)) {
        setPrintError(
          `Printer "${printerName}" not found. Available: ${printers.join(", ")}`,
        );
        setStep("error");
        return;
      }

      await sendToPrinter(printerName, receipt, LINE_WIDTH);

      setStep("success");
      setTimeout(() => onConfirm(), 2000);
    } catch (err) {
      console.error("End of Day print error:", err);
      setPrintError(`Printing failed: ${String(err)}`);
      setStep("error");
    }
  };

  // Retry printing with already confirmed data
  const handleRetryPrint = async () => {
    if (eodConfirmData) {
      await printReceipt(eodConfirmData, offline, unsentCount);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={(e) =>
            e.target === e.currentTarget && step === "confirm" && onClose()
          }
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className={`bg-white rounded-2xl shadow-2xl relative overflow-hidden ${
              step === "summary" ? "w-[900px] max-h-[85vh]" : "w-[480px]"
            }`}
          >
            {/* Step 1: Confirmation */}
            {step === "confirm" && (
              <div className="p-8 text-center">
                <button
                  onClick={onClose}
                  className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={22} />
                </button>

                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-5">
                  <span className="text-3xl">🌙</span>
                </div>

                <h2 className="text-xl font-bold text-gray-800 mb-2">
                  End of Day
                </h2>
                <p className="text-gray-500 mb-8">
                  Are you sure you want to end your shift? This will show your
                  shift summary.
                </p>

                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={onClose}
                    className="flex-1 py-3 rounded-xl font-semibold"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => handleConfirmEndShift()}
                    className="flex-1 py-3 rounded-xl font-semibold bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    Yes, End Shift
                  </Button>
                </div>
              </div>
            )}

            {/* Loading: Fetching EOD details */}
            {step === "loading" && (
              <div className="p-12 text-center">
                <Loader2 className="w-12 h-12 text-blue-600 animate-spin mx-auto mb-5" />
                <p className="text-lg font-bold text-gray-800">
                  Loading Shift Summary...
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Please wait while we fetch your EOD details.
                </p>
              </div>
            )}

            {/* Some sales were refused by the server */}
            {step === "refused" && (
              <div className="p-8 text-center">
                <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-gray-800 mb-2">
                  {refused.length === 1
                    ? "1 sale is not on the server"
                    : `${refused.length} sales are not on the server`}
                </h2>
                <p className="text-sm text-gray-500 mb-4">
                  The server refused {refused.length === 1 ? "it" : "them"}.
                  With a manager PIN you can end the shift without
                  {refused.length === 1 ? " it" : " them"}. Nothing is deleted:
                  this terminal keeps trying, and a sale that is taken later is
                  added to this shift as a late sale.
                </p>
                <ul className="text-left text-sm max-h-48 overflow-y-auto border rounded-lg divide-y mb-6">
                  {refused.map((sale) => (
                    <li key={sale.id} className="p-3">
                      <div className="flex justify-between font-medium">
                        <span>{sale.invoice}</span>
                        <span>{formatCurrency(sale.total)}</span>
                      </div>
                      <p className="text-xs text-red-600">{sale.error}</p>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={onClose}
                    className="flex-1 py-3 rounded-xl font-semibold"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => setAskManager(true)}
                    className="flex-1 py-3 rounded-xl font-semibold bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    Continue with PIN
                  </Button>
                </div>
              </div>
            )}

            {/* Step 2: Summary from get_eod_details */}
            {step === "summary" && eodDetails && (
              <div className="flex flex-col max-h-[85vh]">
                {/* Header */}
                <div className="px-8 pt-6 pb-4 border-b border-gray-100">
                  <button
                    onClick={onClose}
                    className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X size={22} />
                  </button>
                  <h2 className="text-xl font-bold text-gray-800">
                    End of Day - Shift Summary
                  </h2>
                  <p className="text-sm text-gray-500 mt-1">
                    {dayjs().format("MMMM DD, YYYY")} &middot;{" "}
                    {cashierSession?.cashierFullname || "Cashier"}
                  </p>
                </div>

                {offline && (
                  <div
                    role="status"
                    className="mx-8 mt-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
                  >
                    <WifiOff size={20} className="shrink-0" />
                    <p>
                      No connection. These are the figures of this terminal
                      {unsentCount > 0 &&
                        `, with ${unsentCount} ${unsentCount === 1 ? "sale" : "sales"} still to be sent`}
                      . You can end the shift now. The server gets it when the
                      connection returns.
                    </p>
                  </div>
                )}

                {/* Summary Cards */}
                <div className="grid grid-cols-3 gap-3 px-8 py-5">
                  <div className="bg-blue-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-blue-600 font-semibold uppercase tracking-wider mb-1">
                      Total Sales
                    </div>
                    <div className="text-xl font-bold text-blue-800">
                      ₱
                      {eodDetails.total_sales.toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="bg-green-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-green-600 font-semibold uppercase tracking-wider mb-1">
                      Cash Sales
                    </div>
                    <div className="text-xl font-bold text-green-800">
                      ₱
                      {(
                        eodDetails.total_cash ??
                        eodDetails.total_sales -
                          eodDetails.total_cashless_received
                      ).toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="bg-indigo-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-indigo-600 font-semibold uppercase tracking-wider mb-1">
                      Cashless Received
                    </div>
                    <div className="text-xl font-bold text-indigo-800">
                      ₱
                      {eodDetails.total_cashless_received.toLocaleString(
                        "en-PH",
                        { minimumFractionDigits: 2 },
                      )}
                    </div>
                  </div>
                  <div className="bg-orange-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-orange-600 font-semibold uppercase tracking-wider mb-1">
                      Total Discount
                    </div>
                    <div className="text-xl font-bold text-orange-800">
                      ₱
                      {eodDetails.total_discount.toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="bg-purple-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-purple-600 font-semibold uppercase tracking-wider mb-1">
                      Expected Cash
                    </div>
                    <div className="text-xl font-bold text-purple-800">
                      ₱
                      {eodDetails.expected_cash.toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="bg-gray-50 rounded-xl p-4 text-center">
                    <div className="text-xs text-gray-600 font-semibold uppercase tracking-wider mb-1">
                      Transactions
                    </div>
                    <div className="text-xl font-bold text-gray-800">
                      {eodDetails.num_transactions}
                    </div>
                  </div>
                </div>

                {/* Init Cash Fund */}
                <div className="px-8 pb-3">
                  <div className="bg-gray-50 rounded-lg px-4 py-2 text-sm text-gray-600">
                    Initial Cash Fund:{" "}
                    <span className="font-semibold text-gray-800">
                      ₱
                      {eodDetails.init_cash_fund.toLocaleString("en-PH", {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                    {Number(eodDetails.cash_refunds) > 0 && (
                      <>
                        {" "}
                        &middot; Cash refunds for earlier shifts:{" "}
                        <span className="font-semibold text-red-700">
                          -{formatCurrency(eodDetails.cash_refunds!)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Product Breakdown Table */}
                {eodDetails.product_breakdown.length > 0 && (
                  <div className="px-8 pb-4 flex-1 overflow-y-auto">
                    <h3 className="text-sm font-bold text-gray-600 uppercase tracking-wider mb-3">
                      Product Breakdown
                    </h3>
                    <div className="border border-gray-200 rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="text-left px-4 py-3 text-gray-600 font-semibold">
                              Product
                            </th>
                            <th className="text-right px-4 py-3 text-gray-600 font-semibold">
                              Qty
                            </th>
                            <th className="text-right px-4 py-3 text-gray-600 font-semibold">
                              Total Sales
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {eodDetails.product_breakdown.map((p, idx) => (
                            <tr
                              key={p.branch_prod__id}
                              className={`border-t border-gray-100 ${idx % 2 === 0 ? "bg-white" : "bg-gray-50/50"}`}
                            >
                              <td className="px-4 py-3 text-gray-700">
                                {p.branch_prod__prod_name}
                              </td>
                              <td className="px-4 py-3 text-right text-gray-700">
                                {p.total_qty}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-gray-800">
                                ₱
                                {p.total_sales.toLocaleString("en-PH", {
                                  minimumFractionDigits: 2,
                                })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Footer Actions */}
                <div className="px-8 py-4 border-t border-gray-100 flex gap-3 justify-end">
                  <Button
                    variant="outline"
                    onClick={onClose}
                    className="px-6 py-3 rounded-xl font-semibold"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleConfirmAndPrint}
                    className="px-6 py-3 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2"
                  >
                    <Printer size={18} />
                    Confirm & Print
                  </Button>
                </div>
              </div>
            )}

            {/* Confirming: calling confirm_eod POST */}
            {step === "confirming" && (
              <div className="p-12 text-center">
                <Loader2 className="w-12 h-12 text-orange-600 animate-spin mx-auto mb-5" />
                <p className="text-lg font-bold text-gray-800">
                  Confirming End of Day...
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Creating sales report and preparing receipt.
                </p>
              </div>
            )}

            {/* Printing */}
            {step === "printing" && (
              <div className="p-12 text-center">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                  className="w-16 h-16 mx-auto mb-5 flex items-center justify-center"
                >
                  <Printer className="w-10 h-10 text-blue-600" />
                </motion.div>
                <p className="text-lg font-bold text-gray-800">
                  Printing End of Day Report...
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Please wait while the receipt is being printed.
                </p>
              </div>
            )}

            {/* Success */}
            {step === "success" && (
              <div className="p-12 text-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", delay: 0.1 }}
                  className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5"
                >
                  <CheckCircle2 className="w-10 h-10 text-green-600" />
                </motion.div>
                <p className="text-lg font-bold text-green-700">
                  Report Printed Successfully!
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Your shift has ended.
                  {offline &&
                    " It is saved on this terminal and sent when the connection returns."}{" "}
                  Closing...
                </p>
              </div>
            )}

            {/* Error */}
            {step === "error" && (
              <div className="p-12 text-center">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-5">
                  <AlertCircle className="w-10 h-10 text-red-600" />
                </div>
                <p className="text-lg font-bold text-red-700">
                  {eodConfirmData
                    ? "Shift ended, report not printed"
                    : endedElsewhere
                      ? "Shift already ended"
                      : "Operation Failed"}
                </p>
                <p className="text-sm text-gray-500 mt-2 mb-6">{printError}</p>
                <div className="flex gap-3 justify-center">
                  {eodConfirmData || endedElsewhere ? (
                    <Button
                      variant="outline"
                      onClick={onConfirm}
                      className="px-6 py-3 rounded-xl font-semibold"
                    >
                      {eodConfirmData ? "Finish Without Printing" : "Finish"}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() =>
                        setStep(eodDetails ? "summary" : "confirm")
                      }
                      className="px-6 py-3 rounded-xl font-semibold"
                    >
                      Back
                    </Button>
                  )}
                  {eodConfirmData && (
                    <Button
                      onClick={handleRetryPrint}
                      className="px-6 py-3 rounded-xl font-semibold bg-red-600 hover:bg-red-700 text-white"
                    >
                      Retry Print
                    </Button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
          <ManagerPasscodeModal
            isOpen={askManager}
            onClose={() => setAskManager(false)}
            onSuccess={() => handleConfirmEndShift(true)}
            textMessage="Manager PIN to end the shift without these sales"
            branchId={branchId}
            startSession={false}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
