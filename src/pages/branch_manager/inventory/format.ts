/** 12.5, 1,000, never 12.500000001 */
export const amount = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "-"
    : value.toLocaleString("en-PH", { maximumFractionDigits: 4 });

export const signed = (value: number) =>
  `${value > 0 ? "+" : ""}${amount(value)}`;

export const when = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "-";
