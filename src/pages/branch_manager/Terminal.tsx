import DownloadCsv from "@/components/admin/table/DownloadCsv";
import { adminApi } from "@/store/api/Admin";
import { useEffect, useState } from "react";
import { SideBar } from "@/components/admin/SideBar";
import TerminalActionButtons from "@/components/admin/table/TerminalActionButtons";
import DataTable from "@/components/admin/table/Tables";
import { Search } from "@/components/ui/search";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import AddTerminalModal from "@/components/admin/modals/AddTerminalModal";
import {
  useGetAllBranchQuery,
  useGetClientsQuery,
  useGetTerminalQuery,
} from "@/store/api/Admin";
import { PencilLine } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { IdName } from "@/components/admin/modals/AddAccountModal";

const terminalColumns = [
  { key: "client", label: "Account" },
  { key: "branch", label: "Branch" },
  { key: "contract_term", label: "Term(months)" },
  { key: "terminal_id", label: "Terminal ID" },
  { key: "renewal", label: "Renewal Date" },
  { key: "status", label: "Status" },
  { key: "edit", label: "EDIT" },
];

const handleSubmitBranch = () => {
  // console.log("New branch data:", data);
  // Add your API call here to save the branch
};

const nameOf = (list: { data?: { data?: IdName[] } }, id: number) =>
  list.data?.data?.find((x) => String(x.id) === String(id))?.name;

function BMTerminal() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [count, setCount] = useState(0);
  const [useShowMore] = useState(false);
  // const [accountFilter, setAccountFilter] = useState("");

  const [client, setClient] = useState("0");
  const [client1, setClient1] = useState("0");

  const [branch, setBranch] = useState("0");
  const [branch1, setBranch1] = useState("0");

  const [terminalData, setTerminalData] = useState([]);

  const [type, setType] = useState(1);
  const [data, setData] = useState();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
  };

  const handleShowMore = () => {
    console.log("Loading more data...");
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setCurrentPage(1);
  };

  const handleAddTerminal = () => {
    setIsAddModalOpen(true);
  };

  const handleImportCSV = () => {
    console.log("Import CSV clicked");
  };

  const handleGo = () => {
    // console.log("Go clicked with filter:", accountFilter);
    setClient1(client);
    setBranch1(branch);
    setCurrentPage(1);
  };

  const getClientDropdown = useGetClientsQuery({});
  const getBranchDropdown = useGetAllBranchQuery({ cid: client, own: true });
  const getTerminal = useGetTerminalQuery({
    search: searchQuery,
    id: client1,
    bid: branch1,
    page: currentPage,
    pageSize: pageSize,
  });

  useEffect(() => {
    if (getTerminal.isSuccess && getTerminal.data) {
      let data = getTerminal?.data?.results;
      const updated = data.map((item: any) => ({
        ...item,
        branch: getBranchDropdown?.data?.data.find(
          (item1: any) => String(item1.id) === String(item.branch),
        )?.name,
        client: getClientDropdown?.data?.data.find(
          (item1: any) => String(item1.id) === String(item.client),
        )?.name,
        status: (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-none"
          >
            <Checkbox checked={item.status === 1} />
          </div>
        ),
        edit: role === 4 && (
          <PencilLine
            size={18}
            className="cursor-pointer text-orange-500"
            onClick={() => {
              setType(2);
              setData(item);
              setIsAddModalOpen(true);
            }}
          />
        ),
      }));
      console.log("Terminal", updated);
      setTimeout(() => {
        setTerminalData(updated);
        setTotalPages(Math.ceil(getTerminal?.data?.count / pageSize));
        setCount(getTerminal.data.count);
      }, 100);
    }
  }, [
    getTerminal.isSuccess,
    getTerminal.data,
    getClientDropdown.data,
    getBranchDropdown.data,
  ]);

  const role = Number(localStorage.getItem("role"));

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900">
      <SideBar onCollapsedChange={setSidebarCollapsed} />

      <div
        className="flex-1 transition-all duration-300"
        style={{ marginLeft: sidebarCollapsed ? "90px" : "200px" }}
      >
        <div className="p-6">
          <h1 className="text-2xl font-bold mb-4 text-gray-900 dark:text-gray-100">
            Terminal Management
          </h1>

          {role === 4 && (
            <div className="flex items-center justify-between mb-4">
              <div className="flex-1"></div>
              <TerminalActionButtons
                onAddTerminal={handleAddTerminal}
                onImportCSV={handleImportCSV}
              />
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Select value={client} onValueChange={setClient}>
                <SelectTrigger className="w-48 bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700">
                  <SelectValue placeholder="Account Name" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">All Accounts</SelectItem>
                  {getClientDropdown?.data?.data.map((item: IdName) => (
                    <SelectItem value={String(item.id)}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={branch} onValueChange={setBranch}>
                <SelectTrigger className="w-48 bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700">
                  <SelectValue placeholder="Account Name" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">All Branches</SelectItem>
                  {getBranchDropdown?.data?.data.map((item: IdName) => (
                    <SelectItem value={String(item.id)}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                onClick={handleGo}
              >
                Go
              </Button>

              <DownloadCsv
                name="terminals"
                source={adminApi.endpoints.getTerminal}
                filters={{ search: searchQuery, id: client1, bid: branch1 }}
                columns={[
              ["Account", (r) => nameOf(getClientDropdown, r.client)],
              ["Branch", (r) => nameOf(getBranchDropdown, r.branch)],
              ["Terminal ID", (r) => r.terminal_id],
              ["Term (months)", (r) => r.contract_term],
              ["Renewal Date", (r) => r.renewal],
              ["Active", (r) => (r.status === 1 ? "Yes" : "No")],
                ]}
              />
            </div>

            <Search
              placeholder="Search Terminal"
              value={searchQuery}
              onChange={handleSearch}
              onClear={handleClearSearch}
              containerClassName="w-72"
            />
          </div>

          <DataTable columns={terminalColumns} data={terminalData} />

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            pageSize={pageSize}
            onPageSizeChange={handlePageSizeChange}
            pageSizeOptions={[10, 20, 50, 100]}
            totalItems={count}
            showMore={useShowMore}
            onShowMore={handleShowMore}
            className="mt-6"
          />
        </div>
      </div>

      {/* Add Terminal Modal */}
      <AddTerminalModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setData(undefined);
        }}
        onSubmit={handleSubmitBranch}
        type={type}
        setType={setType}
        data={data}
      />
    </div>
  );
}

export default BMTerminal;
