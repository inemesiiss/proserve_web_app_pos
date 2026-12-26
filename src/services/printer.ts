import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./platform";

/** Printer name used on the web, where the browser shows its own dialog. */
export const BROWSER_PRINTER = "Browser print";

/** The printer to use, or "" when one still has to be chosen. */
export const receiptPrinterName = (configured: string) =>
  configured || (isDesktop ? "" : BROWSER_PRINTER);

export const listPrinters = (): Promise<string[]> =>
  isDesktop
    ? invoke<string[]>("list_printers")
    : Promise.resolve([BROWSER_PRINTER]);

export async function printReceipt(
  printerName: string,
  content: string,
  lineWidth: number,
): Promise<void> {
  if (isDesktop) {
    await invoke("print_receipt", { printerName, content });
    return;
  }
  // Thermal printer codes become normal text layout for the browser
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const style = doc.createElement("style");
  style.textContent = `@page{margin:3mm}body{margin:0}
    pre{margin:0;font:${lineWidth > 32 ? 9 : 8}pt/1.25 monospace;white-space:pre-wrap;width:${lineWidth}ch}
    .c{text-align:center}`;
  doc.head.appendChild(style);
  // eslint-disable-next-line no-control-regex
  for (const part of content.split(/(?=\x1Ba[\x00\x01])/)) {
    const pre = doc.createElement("pre");
    if (part.startsWith("\x1Ba\x01")) pre.className = "c";
    // eslint-disable-next-line no-control-regex
    pre.textContent = part.replace(/\x1Ba[\x00\x01]/g, "");
    doc.body.appendChild(pre);
  }
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  // Give the keyboard back, or the next barcode scan goes to the hidden frame
  frame.blur();
  window.focus();
  setTimeout(() => frame.remove(), 60_000);
}
