import { useState } from "react";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { store } from "@/store";
import { isoDay } from "@/function/reusables/reuseables";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
export type CsvColumn = [label: string, value: (row: Row) => unknown];

const PAGE_SIZE = 500;

function cell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  // Excel would run a text like =1+1 as a formula
  if (/^[=+\-@\t\r]/.test(text) && isNaN(Number(text))) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

interface DownloadCsvProps {
  /** Start of the file name */
  name: string;
  /** The endpoint that fills the table: adminApi.endpoints.getBranchList */
  source: { initiate: (args: Row, options: Row) => Row };
  /** Search and filters of the table, so the file has the same rows */
  filters: Record<string, unknown>;
  columns: CsvColumn[];
}

/** Downloads every page of a table, not only the one on the screen */
export default function DownloadCsv({
  name,
  source,
  filters,
  columns,
}: DownloadCsvProps) {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const rows: Row[] = [];
      for (let page = 1; ; page++) {
        const { results, count } = await store
          .dispatch(
            source.initiate(
              { ...filters, page, pageSize: PAGE_SIZE },
              { subscribe: false, forceRefetch: true },
            ),
          )
          .unwrap();
        rows.push(...results);
        if (rows.length >= count || !results.length) break;
      }
      if (!rows.length) {
        toast.info("There is nothing to download.");
        return;
      }
      const lines = [
        columns.map(([label]) => cell(label)),
        ...rows.map((row) => columns.map(([, value]) => cell(value(row)))),
      ].map((line) => line.join(","));
      // The mark in front makes Excel read letters like \u00f1 correctly
      const text = "\ufeff" + lines.join("\r\n");
      saveAs(
        new Blob([text], { type: "text/csv;charset=utf-8" }),
        `${name}_${isoDay()}.csv`,
      );
    } catch (error) {
      console.error("CSV download failed:", error);
      toast.error("The file could not be made. Check the connection.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      className="bg-blue-500 hover:bg-blue-600 text-white"
      onClick={download}
      disabled={busy}
    >
      {busy ? "Preparing..." : "Download CSV"}
    </Button>
  );
}
