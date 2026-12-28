import DownloadCsv from "@/components/admin/table/DownloadCsv";
import { adminApi } from "@/store/api/Admin";
import { useEffect, useState } from "react";
import { SideBar } from "@/components/admin/SideBar";
import BranchActionButtons from "@/components/admin/table/BranchActionButtons";
import AddBranchModal from "@/components/admin/modals/AddBranchModal";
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
import { useGetBranchListQuery, useGetClientsQuery } from "@/store/api/Admin";
import type { IdName } from "@/components/admin/modals/AddAccountModal";
import { PencilLine, ReceiptText } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import UploadBranchModal from "@/components/admin/modals/UploadBranchModal";
import AddBranchReceiptModal from "@/components/admin/modals/AddBranchReceipt";

const branchColumns = [
  { key: "client", label: "Account Name" },
  { key: "code", label: "Branch Code" },
  { key: "name", label: "Branch" },
  { key: "address", label: "ADDRESS" },
  { key: "receipt", label: "Receipt" },
  { key: "status", label: "ACTIVE" },
  { key: "edit", label: "EDIT" },
];

const nameOf = (list: { data?: { data?: IdName[] } }, id: number) =>
  list.data?.data?.find((x) => String(x.id) === String(id))?.name;

function BMBranch() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [count, setCount] = useState(0);
  const [useShowMore] = useState(false);
  const [accountFilter, setAccountFilter] = useState("0");
  const [accountFilter1, setAccountFilter1] = useState("0");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isUpModalOpen, setIsUpModalOpen] = useState(false);

  const [isUpReceipt, setIsUpReceipt] = useState(false);
  const [activeClientN, setActiveClientN] = useState("");
  const [activeBranchN, setActiveBranchN] = useState("");
  const [activeBranch, setActiveBranch] = useState("0");
  const [activeReceipt, setActiveReceipt] = useState("0");

  const [branchData, setBranchData] = useState([]);

  const [type, setType] = useState(1);
  const [data, setData] = useState();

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

  const handleAddBranch = () => {
    setIsAddModalOpen(true);
  };

  const handleImportCSV = () => {
    setIsUpModalOpen(true);
    // console.log("Import CSV clicked");
  };

  const handleGo = () => {
    setAccountFilter1(accountFilter);
    setCurrentPage(1);
  };

  const handleSubmitBranch = (data: any) => {
    console.log("New branch data:", data);
    // Add your API call here to save the branch
  };

  const getClientDropdown = useGetClientsQuery({});

  const getBranches = useGetBranchListQuery({
    search: searchQuery,
    id: accountFilter1,
    page: currentPage,
    pageSize: pageSize,
  });
  //   console.log("Clients: ", getClients?.data?.data);

  useEffect(() => {
    if (getBranches.isSuccess && getBranches.data) {
      let data = getBranches?.data?.results;
      const updated = data.map((item: any) => ({
        ...item,
        receipt: (
          <ReceiptText
            size={18}
            className="cursor-pointer text-blue-500"
            onClick={() => {
              setType(1);
              setActiveClientN(
                getClientDropdown?.data?.data.find(
                  (item1: any) => item1.id === item.client,
                )?.name,
              );
              setActiveBranchN(item?.name);
              setActiveBranch(item?.id);
              setIsUpReceipt(true);
              setActiveReceipt(item?.rid);
            }}
          />
        ),
        client: getClientDropdown?.data?.data.find(
          (item1: any) => item1.id === item.client,
        )?.name,
        address:
          item.block_no +
          " " +
          item.subdivision +
          " " +
          item.street +
          " " +
          (item.address1 ?? ""),
        status: (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-none"
          >
            <Checkbox checked={item.status === 1} />
          </div>
        ),
        edit: (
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

      console.log("Branch Data: ", updated);
      setBranchData(updated);
      setTotalPages(Math.ceil(getBranches?.data?.count / pageSize));
      setCount(getBranches.data.count);
    }
  }, [
    getBranches.isSuccess,
    getBranches.data,
    getClientDropdown.data,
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
            Branch Management
          </h1>

          {(role === 4 || role === 3) && (
            <div className="flex items-center justify-between mb-4">
              <div className="flex-1"></div>
              <BranchActionButtons
                onAddBranch={handleAddBranch}
                onImportCSV={handleImportCSV}
              />
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Select value={accountFilter} onValueChange={setAccountFilter}>
                <SelectTrigger className="w-48 bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700">
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">All Accounts</SelectItem>
                  {getClientDropdown?.data?.data.map((item: IdName) => (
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
                name="branches"
                source={adminApi.endpoints.getBranchList}
                filters={{ search: searchQuery, type: "", id: accountFilter1 }}
                columns={[
              ["Account Name", (r) => nameOf(getClientDropdown, r.client)],
              ["Branch Code", (r) => r.code],
              ["Branch", (r) => r.name],
              [
                "Address",
                (r) =>
                  [r.block_no, r.subdivision, r.street, r.address1]
                    .filter(Boolean)
                    .join(" "),
              ],
              ["Contact Person", (r) => r.contact_person],
              ["Contact No", (r) => r.contact_no],
              ["Email", (r) => r.email],
              ["Active", (r) => (r.status === 1 ? "Yes" : "No")],
                ]}
              />
            </div>

            <Search
              placeholder="Search Branch"
              value={searchQuery}
              onChange={handleSearch}
              onClear={handleClearSearch}
              containerClassName="w-72"
            />
          </div>

          <DataTable columns={branchColumns} data={branchData} />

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

      {/* Add Branch Modal */}
      <AddBranchModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
        }}
        onSubmit={handleSubmitBranch}
        type={type}
        setType={setType}
        data={data}
      />

      <UploadBranchModal
        isOpen={isUpModalOpen}
        onClose={() => {
          setIsUpModalOpen(false);
        }}
        onSubmit={handleSubmitBranch}
        type={type}
      />

      {/* Add Receipt Modal */}
      <AddBranchReceiptModal
        isOpen={isUpReceipt}
        onClose={() => {
          setIsUpReceipt(false);
        }}
        onSubmit={handleSubmitBranch}
        type={type}
        setType={setType}
        data={activeReceipt}
        name={activeBranchN}
        cname={activeClientN}
        id={activeBranch}
      />
    </div>
  );
}

export default BMBranch;
