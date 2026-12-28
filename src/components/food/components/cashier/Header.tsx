import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import BackButton from "./BackButton";
import DeviceSettingsModal from "@/components/admin/modals/DeviceSettingsModal";
import BreakModal from "./BreakModal";
import type { BreakType } from "./BreakModal";
import CameraModal from "./CameraModal";
import CashFundModal from "./CashFundModal";
import type { CashFundData } from "./CashFundModal";
import { Button } from "@/components/ui/button";
import { Settings, Coffee, UserCircle, LogOut, Moon } from "lucide-react";
import { currentBreak, getCashierSession } from "@/utils/cashierSession";
import { startBreak } from "@/services/shift";
import { toast } from "sonner";
import EndOfDayModal from "./EndOfDayModal";
import SyncStatus from "./SyncStatus";

interface HeaderProps {
  headerText: string;
  to?: string; // optional, can skip if no back nav needed
  showSettings?: boolean; // controls visibility of settings button
  showBreak?: boolean; // controls visibility of break button
  showCashFund?: boolean; // controls visibility of cash fund button
  showEndOfDay?: boolean; // controls visibility of end of day button
  cashierName?: string; // cashier name to display
  onCashierLogout?: () => void; // callback when cashier clicks logout
  onEndOfDay?: () => void; // callback when end of day is confirmed
}

export default function Header({
  headerText,
  to,
  showSettings = false,
  showBreak = false,
  showCashFund = false,
  showEndOfDay = false,
  cashierName,
  onCashierLogout,
  onEndOfDay,
}: HeaderProps) {
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [showBreakModal, setShowBreakModal] = useState(false);
  const [showBreakCamera, setShowBreakCamera] = useState(false);
  const [showCashFundModal, setShowCashFundModal] = useState(false);
  const [selectedBreak, setSelectedBreak] = useState<BreakType | null>(null);
  const [isOnBreak, setIsOnBreak] = useState(false);
  const [showEndOfDayModal, setShowEndOfDayModal] = useState(false);

  // Follow breaks that start or end, and another cashier signing in
  useEffect(() => {
    const check = () => setIsOnBreak(currentBreak() !== null);
    check();
    window.addEventListener("breakStatusChanged", check);
    return () => window.removeEventListener("breakStatusChanged", check);
  }, [cashierName]);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const handleBreakClick = () => {
    // A break is ended with Time In on the break screen
    if (!isOnBreak) setShowBreakModal(true);
  };

  const handleBreakConfirm = (breakData: BreakType) => {
    setSelectedBreak(breakData);
    setShowBreakModal(false);
    setShowBreakCamera(true);
  };

  const handleCameraCapture = async (imageData: string) => {
    setShowBreakCamera(false);
    const session = getCashierSession();
    const branchId = Number(localStorage.getItem("branch"));
    if (!selectedBreak || !session || !branchId) {
      toast.error("No active cashier session found");
      return;
    }
    try {
      await startBreak(
        {
          branchId,
          userId: session.cashierId,
          cashierName: session.cashierFullname,
        },
        selectedBreak.durationMinutes,
        imageData,
      );
      toast.success(`${selectedBreak.name} started`);
    } catch (error) {
      console.error("Break could not be saved:", error);
      toast.error("The break was not started", {
        description: "This device could not save it. Please try again.",
      });
    }
  };

  const handleCashFundConfirm = (fundData: CashFundData) => {
    console.log("Cash fund confirmed:", fundData);
    // TODO: Save cash fund data to backend
    // You can send fundData to your API here
  };

  return (
    <>
      <motion.header
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="fixed top-0 left-0 right-0 z-50 bg-white shadow-md border-b border-gray-200 
                   flex items-center justify-between px-6 py-4"
      >
        <div className="flex items-center gap-4">
          {to && <BackButton to={to} label="Back" />}
          <h2 className="text-2xl font-bold text-blue-700">{headerText}</h2>
        </div>

        <div className="flex items-center gap-4">
          <SyncStatus />
          {/* Cashier name display - clickable for logout */}
          {cashierName && (
            <div className="relative">
              <button
                onClick={() => setShowLogoutConfirm(!showLogoutConfirm)}
                className="flex items-center gap-2 bg-blue-50 px-4 py-2 rounded-full border border-blue-200 hover:bg-blue-100 hover:border-blue-300 transition-colors cursor-pointer"
              >
                <UserCircle size={20} className="text-blue-600" />
                <span className="text-sm font-semibold text-blue-700">
                  {cashierName}
                </span>
              </button>

              {/* Logout dropdown */}
              {showLogoutConfirm && (
                <div className="absolute top-full right-0 mt-2 bg-white rounded-xl shadow-lg border border-gray-200 p-3 min-w-[200px] z-50">
                  <p className="text-sm text-gray-600 mb-3">
                    End your cashier session?
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowLogoutConfirm(false)}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setShowLogoutConfirm(false);
                        onCashierLogout?.();
                      }}
                      className="flex-1 bg-red-600 hover:bg-red-700 text-white"
                    >
                      <LogOut size={14} className="mr-1" />
                      Logout
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          {showBreak && (
            <Button
              onClick={handleBreakClick}
              disabled={isOnBreak}
              className={`
                px-4 py-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 font-semibold
                ${
                  isOnBreak
                    ? "bg-gray-400 cursor-not-allowed text-white"
                    : "bg-green-600 hover:bg-green-700 text-white"
                }
              `}
              title={isOnBreak ? "Currently on break" : "Take a Break"}
            >
              <Coffee size={18} />
              {isOnBreak ? "On Break" : "Take a Break"}
            </Button>
          )}
          {showEndOfDay && (
            <Button
              onClick={() => setShowEndOfDayModal(true)}
              className="px-4 py-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 font-semibold bg-orange-600 hover:bg-orange-700 text-white"
              title="End of Day"
            >
              <Moon size={18} />
              End of Day
            </Button>
          )}
          {/* {showCashFund && (
            <Button
              onClick={() => setShowCashFundModal(true)}
              className="px-4 py-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 font-semibold bg-blue-600 hover:bg-blue-700 text-white"
              title="Cash Fund Setup"
            >
              <Wallet size={18} />
              Cash Fund
            </Button>
          )} */}
          {showSettings && (
            <Button
              onClick={() => setShowDeviceSettings(true)}
              className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center group p-0"
              title="Device Settings"
            >
              <Settings
                size={20}
                className="group-hover:rotate-90 transition-transform duration-300"
              />
            </Button>
          )}
        </div>
      </motion.header>
      {showSettings && (
        <DeviceSettingsModal
          isOpen={showDeviceSettings}
          onClose={() => setShowDeviceSettings(false)}
        />
      )}

      {showBreak && (
        <>
          <BreakModal
            isOpen={showBreakModal}
            onClose={() => setShowBreakModal(false)}
            onConfirmBreak={handleBreakConfirm}
          />

          <CameraModal
            isOpen={showBreakCamera}
            onClose={() => setShowBreakCamera(false)}
            onCapture={handleCameraCapture}
            title="Break In"
            description={`${selectedBreak?.name || "Break"} - Take a photo to start your break`}
            badge={{ emoji: "🟢", text: "Starting Break", color: "green" }}
            confirmButtonText="Confirm & Start Break"
            allowWithoutPhoto
          />
        </>
      )}

      {showCashFund && (
        <CashFundModal
          isOpen={showCashFundModal}
          onClose={() => setShowCashFundModal(false)}
          onConfirmFund={handleCashFundConfirm}
        />
      )}

      {showEndOfDay && (
        <EndOfDayModal
          isOpen={showEndOfDayModal}
          onClose={() => setShowEndOfDayModal(false)}
          onConfirm={() => {
            setShowEndOfDayModal(false);
            if (onEndOfDay) onEndOfDay();
          }}
        />
      )}
    </>
  );
}
