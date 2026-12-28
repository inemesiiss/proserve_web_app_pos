import type { ReactNode } from "react";
import { Navigate, Route } from "react-router-dom";
import AdminGate from "@/components/AdminGate";
import AdminLayout from "@/components/admin/layout";
import { ReportsLayout } from "@/pages/branch_manager/reports/ReportsLayout";
import {
  AREA_MANAGER,
  CLIENT_ADMIN,
  MANAGER,
  SUPER_ADMIN,
} from "@/utils/roles";

// Branch Manager Pages
import BMDashboard from "@/pages/branch_manager/Dashboard";
import BMAccounts from "@/pages/branch_manager/Accounts";
import BMBranch from "@/pages/branch_manager/Branch";
import BMProduct from "@/pages/branch_manager/Product";
import BMTerminal from "@/pages/branch_manager/Terminal";
import BMUser from "@/pages/branch_manager/User";

// Branch Manager Reports
import BMReportTransaction from "@/pages/branch_manager/reports/Transaction";
import BMProductMixReport from "@/pages/branch_manager/reports/ProductReport";
import BMAttendanceReport from "@/pages/branch_manager/reports/AttendanceReport";
import BMSalesReport from "@/pages/branch_manager/reports/SalesReport";
import BMCategory from "@/pages/branch_manager/Category";
import BMComposition from "@/pages/branch_manager/Composition";
import BMUserAccess from "@/pages/branch_manager/UserAccess";
import BMStock from "@/pages/branch_manager/inventory/Stock";
import BMRecipes from "@/pages/branch_manager/inventory/Recipes";
import BMStockReport from "@/pages/branch_manager/inventory/StockReport";

interface BMRoutesProps {
  setLoggedIn?: (v: boolean) => void;
}

const SUPER = [SUPER_ADMIN];
const ADMINS = [CLIENT_ADMIN, SUPER_ADMIN];
const MANAGERS = [MANAGER, AREA_MANAGER, ...ADMINS];

export const getBMRoutes = ({ setLoggedIn }: BMRoutesProps) => {
  const page = (path: string, element: ReactNode, roles: number[]) => (
    <Route
      path={path}
      element={
        <AdminGate roles={roles}>
          <AdminLayout setLoggedIn={setLoggedIn}>{element}</AdminLayout>
        </AdminGate>
      }
    />
  );
  const report = (path: string, element: ReactNode, roles?: number[]) => (
    <Route
      path={path}
      element={
        <AdminGate roles={roles}>
          <ReportsLayout>{element}</ReportsLayout>
        </AdminGate>
      }
    />
  );
  return (
    <>
      {report("/bm/dashboard", <BMDashboard />)}
      {page("/bm/accounts", <BMAccounts />, SUPER)}
      {page("/bm/branch", <BMBranch />, MANAGERS)}
      {page("/bm/product/product", <BMProduct />, MANAGERS)}
      {page("/bm/product/composition", <BMComposition />, MANAGERS)}
      {page("/bm/product/category", <BMCategory />, MANAGERS)}
      {page("/bm/terminal", <BMTerminal />, MANAGERS)}
      {page("/bm/users/manager", <BMUser />, ADMINS)}
      {page("/bm/users/user", <BMUserAccess />, MANAGERS)}
      {report("/bm/reports/sales", <BMSalesReport />)}
      {report("/bm/reports/transaction", <BMReportTransaction />)}
      {report("/bm/reports/product", <BMProductMixReport />)}
      {report("/bm/reports/attendance", <BMAttendanceReport />)}
      {report("/bm/inventory/stock", <BMStock />, MANAGERS)}
      {report("/bm/inventory/recipes", <BMRecipes />, MANAGERS)}
      {report("/bm/inventory/report", <BMStockReport />, MANAGERS)}
      {/* The address it had before */}
      <Route
        path="/bm/dashboard-sales"
        element={<Navigate to="/bm/dashboard" replace />}
      />
    </>
  );
};
