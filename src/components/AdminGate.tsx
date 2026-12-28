import { useEffect, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import { clearManagerToken, useManagerToken } from "@/services/managerAccess";
import { currentRole, homePage, isTerminalLogin } from "@/utils/roles";

const IDLE_MS = 15 * 60 * 1000;

interface AdminGateProps {
  children: ReactNode;
  /** Roles that may open the page. Without it: everyone. */
  roles?: number[];
}

/** Admin pages: on a terminal only after the PIN of a manager */
export default function AdminGate({ children, roles }: AdminGateProps) {
  const role = currentRole();
  const token = useManagerToken();
  const needsPin = isTerminalLogin(role);

  // A manager who walks away must not leave the pages open for others
  useEffect(() => {
    if (!needsPin || !token) return;
    let timer = 0;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        clearManagerToken();
        toast.info("Managers Access was closed after 15 minutes without use.");
      }, IDLE_MS);
    };
    const events = ["pointerdown", "keydown", "wheel"];
    events.forEach((name) => window.addEventListener(name, restart));
    restart();
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, restart));
    };
  }, [needsPin, token]);

  if (needsPin && !token) return <Navigate to="/food/main" replace />;
  if (roles && !roles.includes(role)) {
    return <Navigate to={homePage(role)} replace />;
  }
  return <>{children}</>;
}
