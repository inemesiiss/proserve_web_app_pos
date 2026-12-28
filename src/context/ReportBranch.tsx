import { createContext, useContext, useState } from "react";
import { useGetBranchListQuery, useGetClientsQuery } from "@/store/api/Admin";
import { CASHIER, currentRole, SUPER_ADMIN } from "@/utils/roles";

interface BranchRow {
  id: number;
  name: string;
  client: number;
}

export interface ReportBranch {
  /** 0 when this login has no branch */
  branchId: number;
  branchName: string;
}

const KEY = "report_branch";
const Context = createContext<ReportBranch>({ branchId: 0, branchName: "" });
export const ReportBranchProvider = Context.Provider;

/** The branch chosen above the report */
export const useReportBranch = () => useContext(Context);

/** The branches this login can see, and the one that is chosen */
export function useBranchChoice() {
  const role = currentRole();
  const own = Number(localStorage.getItem("branch"));
  const { data, isLoading, isError } = useGetBranchListQuery(
    { search: "", id: 0, type: "", page: 1, pageSize: 500 },
    { skip: role === CASHIER },
  );
  const { data: clients } = useGetClientsQuery(
    {},
    { skip: role !== SUPER_ADMIN },
  );
  // Remembered, so every report shows the same branch
  const [chosen, setChosen] = useState(() =>
    Number(sessionStorage.getItem(KEY)),
  );

  const rows: BranchRow[] = data?.results ?? [];
  const branches = rows.map((b) => ({
    id: b.id,
    name: [
      clients?.data?.find((c: { id: number }) => c.id === b.client)?.name,
      b.name,
    ]
      .filter(Boolean)
      .join(" - "),
  }));
  const branch =
    branches.find((b) => b.id === chosen) ??
    branches.find((b) => b.id === own) ??
    branches[0];

  return {
    branches,
    branchId: branch?.id ?? (isLoading ? 0 : own),
    branchName: branch?.name ?? "",
    isLoading,
    isError,
    choose: (id: number) => {
      sessionStorage.setItem(KEY, String(id));
      setChosen(id);
    },
  };
}
