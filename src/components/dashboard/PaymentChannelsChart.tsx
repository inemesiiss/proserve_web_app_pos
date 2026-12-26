import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Chart from "react-apexcharts";
import { formatCurrency } from "@/function/reusables/reuseables";
import ChartLoading from "./ChartLoading";

interface PaymentChannelsChartProps {
  /** Sales by way of payment. Not sent by older servers. */
  channels?: Record<"cash" | "gcash" | "maya", number>;
  isLoading: boolean;
}

const CHANNELS = [
  { key: "cash", name: "Cash", fill: "#06b6d4" },
  { key: "gcash", name: "GCash", fill: "#8b5cf6" },
  { key: "maya", name: "Maya", fill: "#ec4899" },
] as const;

export default function PaymentChannelsChart({
  channels,
  isLoading,
}: PaymentChannelsChartProps) {
  if (isLoading) {
    return <ChartLoading height={300} />;
  }
  const values = CHANNELS.map((c) => Number(channels?.[c.key] ?? 0));

  return (
    <Card className="bg-white shadow-sm">
      <CardHeader>
        <CardTitle className="text-lg">Payment Channels</CardTitle>
      </CardHeader>
      <CardContent>
        {values.some((v) => v > 0) ? (
          <Chart
            options={{
              chart: { type: "donut" as const },
              labels: CHANNELS.map((c) => c.name),
              colors: CHANNELS.map((c) => c.fill),
              legend: { position: "bottom" as const },
              tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
            }}
            series={values}
            type="donut"
            height={300}
          />
        ) : (
          <div className="h-[300px] flex items-center justify-center text-gray-500">
            No sales in this period
          </div>
        )}
      </CardContent>
    </Card>
  );
}
