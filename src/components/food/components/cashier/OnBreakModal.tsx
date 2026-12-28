import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Coffee, ArrowLeft, LogIn, Loader2, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  breakTime,
  currentBreak,
  getCashierSession,
} from "@/utils/cashierSession";
import { endBreak } from "@/services/shift";
import CameraModal from "./CameraModal";

interface OnBreakModalProps {
  isOpen: boolean;
  onTimeIn: () => void;
  onSwitchCashier: () => void;
  cashierName?: string;
}

const formatTime = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  return [seconds / 3600, (seconds % 3600) / 60, seconds % 60]
    .map((n) => String(Math.floor(n)).padStart(2, "0"))
    .join(":");
};

export default function OnBreakModal({
  isOpen,
  onTimeIn,
  onSwitchCashier,
  cashierName = "Cashier",
}: OnBreakModalProps) {
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());
  const [showCamera, setShowCamera] = useState(false);
  const [isTimingIn, setIsTimingIn] = useState(false);

  useEffect(() => {
    if (!isOpen) return setShowCamera(false);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const until = isOpen ? currentBreak()?.until : undefined;
  const left = until ? new Date(until).getTime() - now : 0;
  // A break only ends with Time In, so the real length is recorded and the
  // register never opens by itself
  const overdue = left <= 0;

  const handleTimeIn = async (photo: string) => {
    setShowCamera(false);
    const session = getCashierSession();
    const branchId = Number(localStorage.getItem("branch"));
    if (!session || !branchId) return onSwitchCashier(); // asks for the PIN
    setIsTimingIn(true);
    try {
      await endBreak(
        {
          branchId,
          userId: session.cashierId,
          cashierName: session.cashierFullname,
        },
        photo,
      );
      onTimeIn();
    } catch (error) {
      console.error("End of break could not be saved:", error);
      toast.error("Time In was not saved", {
        description: "This device could not save it. Please try again.",
      });
    } finally {
      setIsTimingIn(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={`fixed inset-0 bg-gradient-to-br z-[100] flex items-center justify-center ${
              overdue ? "from-red-700 to-red-900" : "from-amber-700 to-orange-800"
            }`}
          >
            <div className="text-center text-white p-8">
              <Coffee className="w-20 h-20 mx-auto mb-4 opacity-90" />

              <h1 className="text-3xl font-bold mb-2">
                {overdue ? "Break is over" : "On Break"}
              </h1>
              <p className="mb-8">{cashierName}</p>

              <div className="bg-black/20 rounded-2xl p-6 mb-8">
                <p className="text-sm mb-2">
                  {overdue ? "Over by" : "Time Remaining"}
                </p>
                <div className="text-6xl font-mono font-bold tracking-wider">
                  {formatTime(Math.abs(left))}
                </div>
                {until && (
                  <p className="text-sm mt-3">
                    {overdue ? "Break ended at" : "Break ends at"}{" "}
                    {breakTime(until)}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-4 w-full max-w-sm mx-auto">
                <Button
                  onClick={() => setShowCamera(true)}
                  disabled={isTimingIn}
                  className="py-6 bg-white text-gray-900 hover:bg-gray-100 font-semibold"
                >
                  {isTimingIn ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Timing In...
                    </>
                  ) : (
                    <>
                      <LogIn className="w-5 h-5 mr-2" />
                      Time In
                    </>
                  )}
                </Button>
                <div className="flex gap-4">
                  <Button
                    variant="outline"
                    onClick={() => navigate("/food/main")}
                    className="flex-1 py-6 bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white"
                  >
                    <ArrowLeft className="w-5 h-5 mr-2" />
                    Back
                  </Button>
                  <Button
                    variant="outline"
                    onClick={onSwitchCashier}
                    className="flex-1 py-6 bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white"
                  >
                    <Users className="w-5 h-5 mr-2" />
                    Switch Cashier
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <CameraModal
        isOpen={showCamera}
        onClose={() => setShowCamera(false)}
        onCapture={handleTimeIn}
        title="Time In"
        description="Take a photo to end your break"
        badge={{
          emoji: "🟢",
          text: "Ending Break",
          color: "green",
        }}
        confirmButtonText="Confirm & Time In"
        allowWithoutPhoto
      />
    </>
  );
}
