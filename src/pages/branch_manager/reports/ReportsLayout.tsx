import { useState, useEffect } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { SideBar } from "@/components/admin/SideBar";
import UpperNavBar from "@/components/admin/UpperNavBar";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ReportBranchProvider, useBranchChoice } from "@/context/ReportBranch";
import { Loader2 } from "lucide-react";

interface ReportsLayoutProps {
  children: ReactNode;
}

export function ReportsLayout({ children }: ReportsLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("sidebar_collapsed") === "1",
  );
  const { branches, branchId, branchName, isLoading, isError, choose } =
    useBranchChoice();
  const [isTransitioning, setIsTransitioning] = useState(false);
  const location = useLocation();

  // Show loader during page transition
  useEffect(() => {
    setIsTransitioning(true);
    const timer = setTimeout(() => {
      setIsTransitioning(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [location.pathname]);

  return (
    <div className="flex flex-col h-screen bg-gray-50 dark:bg-gray-900">
      <UpperNavBar />

      <div className="flex flex-1 overflow-hidden">
        <SideBar onCollapsedChange={setSidebarCollapsed} />

        <div
          className="flex-1 transition-all duration-300 flex flex-col"
          style={{ marginLeft: sidebarCollapsed ? "90px" : "200px" }}
        >
          {branches.length === 1 && (
            <p className="px-6 pt-5 text-sm font-medium">
              Branch: {branchName}
            </p>
          )}
          {branches.length > 1 && (
            <div className="flex items-center gap-3 px-6 pt-5">
              <Label htmlFor="report-branch">Branch</Label>
              <Select
                value={String(branchId)}
                onValueChange={(id) => choose(Number(id))}
              >
                <SelectTrigger id="report-branch" className="w-[320px]">
                  <SelectValue placeholder="Choose a branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <AnimatePresence mode="wait">
            {isTransitioning || isLoading ? (
              <motion.div
                key="loader"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center justify-center flex-1"
              >
                <div className="flex flex-col items-center gap-4">
                  <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                  <p className="text-gray-600 dark:text-gray-400">
                    Loading page...
                  </p>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`${location.pathname} ${branchId}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.2 }}
                className="flex-1 overflow-y-auto"
              >
                {branchId ? (
                  <ReportBranchProvider value={{ branchId, branchName }}>
                    {children}
                  </ReportBranchProvider>
                ) : (
                  <p className="p-6 text-gray-500">
                    {isError
                      ? "The branches could not be loaded. Check the connection and open this page again."
                      : "There is no branch yet. Add one under Branch to see its sales here."}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
