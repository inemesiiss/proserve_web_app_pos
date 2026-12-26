import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.css";
import App from "./App.tsx";
import { AuthProvider } from "@/context/AuthProvider";
import { isDesktop } from "@/services/platform";

// The web version also opens offline. The desktop app has its files built in.
if (import.meta.env.PROD && !isDesktop && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(console.error);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);
