import { useState } from "react";
import { SideBar } from "@/components/admin/SideBar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGetBranchListQuery, useGetClientsQuery } from "@/store/api/Admin";
import DashboardSales from "./DashboardSales";

interface BranchRow {
  id: number;
  name: string;
  client: number;
}

/** First page for administrators: the real sales of one branch at a time */
function BMDashboard() {
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    localStorage.getItem("sidebar_collapsed") === "1" ? 90 : 200,
  );
  const isSuperAdmin = localStorage.getItem("role") === "4";
  const { data, isLoading, isError } = useGetBranchListQuery({
    search: "",
    id: 0,
    type: "",
    page: 1,
    pageSize: 500,
  });
  const { data: clients } = useGetClientsQuery({}, { skip: !isSuperAdmin });
  const branches: BranchRow[] = data?.results ?? [];
  const clientName = (id: number) =>
    clients?.data?.find((c: { id: number }) => c.id === id)?.name;

  const [chosen, setChosen] = useState("");
  const own = localStorage.getItem("branch");
  const branchId =
    chosen ||
    String(
      (branches.find((b) => String(b.id) === own) ?? branches[0])?.id ?? "",
    );

  return (
    <SidebarProvider>
      <SideBar
        onCollapsedChange={(collapsed) => setSidebarWidth(collapsed ? 90 : 200)}
      />
      <div className="w-full" style={{ paddingLeft: `${sidebarWidth}px` }}>
        <div className="flex items-center gap-3 px-5 pt-5">
          <Label htmlFor="dashboard-branch">Branch</Label>
          <Select value={branchId} onValueChange={setChosen}>
            <SelectTrigger id="dashboard-branch" className="w-[320px]">
              <SelectValue
                placeholder={isLoading ? "Loading..." : "Choose a branch"}
              />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {[clientName(b.client), b.name].filter(Boolean).join(" - ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {branchId ? (
          <DashboardSales key={branchId} branchId={Number(branchId)} />
        ) : (
          !isLoading && (
            <p className="p-5 text-gray-500">
              {isError
                ? "The branches could not be loaded. Check the connection and open this page again."
                : "There is no branch yet. Add one under Branch to see its sales here."}
            </p>
          )
        )}
      </div>
    </SidebarProvider>
  );
}

export default BMDashboard;
