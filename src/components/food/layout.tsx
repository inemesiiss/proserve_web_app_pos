// Removed settings modal/button logic
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { startPosSync } from "@/services/posSync";
import { clearManagerToken } from "@/services/managerAccess";
import type { ReactNode } from "react";
import UpperNavBar from "./components/cashier/UpperNavBar";
import FoodOrderSummary from "./components/cashier/OrderSummary";
import FoodTotalDiscountPaymentSection from "./components/cashier/OrderTotalDIscountPayment";

interface LayoutProps {
  children: ReactNode;
  setLoggedIn?: (v: boolean) => void;
  showOrderSummary?: boolean;
  showUpperNavBar?: boolean;
}

export default function FoodLayout({
  children,
  setLoggedIn,
  showOrderSummary = true,
  showUpperNavBar = false,
}: LayoutProps) {
  const location = useLocation();
  const isTransactionPage = location.pathname.startsWith("/food/transaction");

  // Back at the terminal: the admin pages need the manager PIN again
  useEffect(clearManagerToken, []);

  // Keep products, prices and unsent sales in sync on every POS screen
  useEffect(() => {
    const branchId = Number(localStorage.getItem("branch"));
    if (branchId) return startPosSync(branchId);
  }, []);

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* 🔹 UPPER NAVBAR */}
      <UpperNavBar setLoggedIn={setLoggedIn} isBlank={showUpperNavBar} />

      {/* 🔹 MAIN CONTENT AREA */}
      <div className="flex flex-1 overflow-hidden">
        {/* MAIN CONTENT */}
        <main className={`flex-1 overflow-y-auto no-scrollbar`}>
          {children}
        </main>

        {/* 🔹 RIGHT SIDE PANEL */}
        {showOrderSummary && isTransactionPage && (
          <aside className="w-[700px] shrink-0 bg-white border-l border-gray-200 shadow-md overflow-hidden p-4 flex flex-row gap-4">
            {/* Each section independent in width & scroll */}
            <div className="flex-1 overflow-y-auto border-r border-gray-100">
              <FoodOrderSummary />
            </div>

            <div className="flex-1 overflow-y-auto">
              <FoodTotalDiscountPaymentSection />
            </div>
          </aside>
        )}
      </div>
      {/* Device Settings Modal removed, now handled in UpperNavBar */}
    </div>
  );
}
