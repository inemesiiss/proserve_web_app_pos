import { useReportBranch } from "@/context/ReportBranch";
import DashboardSales from "./DashboardSales";

/** First page: the real sales of one branch at a time */
export default function BMDashboard() {
  const { branchId } = useReportBranch();
  return <DashboardSales branchId={branchId} />;
}
