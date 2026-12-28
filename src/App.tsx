import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
// import { useEffect, useState } from "react";

// Context Providers
import { FoodOrderProvider } from "./context/food/FoodOrderProvider";
import { ThemeProvider } from "./context/ThemeProvider";

// Route Modules
// import { getKioskRoutes } from "./routes/KioskRoutes";
import { getFoodRoutes } from "./routes/FoodRoutes";
import { getBMRoutes } from "./routes/BMRoutes";
// import LoginPage from "./pages/authentication/Login";
import WebLoginPage from "./pages/authentication/WebLogin";
import { store } from "./store";
import { Provider } from "react-redux";
import { useAuth } from "@/context/AuthProvider";
import LoadingOverlay from "./components/reusables/transition-loader";
import { Toaster } from "./components/ui/sonner";
import { SessionExpiryListener } from "./components/reusables/SessionExpiryListener";
import { homePage } from "./utils/roles";
import AccountActivation from "./pages/branch_manager/AccountActivation";

export default function App() {
  // const [loggedIn, setLoggedIn] = useState(false);
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingOverlay />;
  }

  console.log("isAuthenticated: ", isAuthenticated);

  return (
    <Provider store={store}>
      <BrowserRouter>
        <ThemeProvider>
          <FoodOrderProvider>
            <Routes>
              {!isAuthenticated ? (
                <>
                  <Route path="/login" element={<WebLoginPage />} />
                  <Route
                    path="/account-activation/:key"
                    element={<AccountActivation />}
                  />
                  <Route path="/" element={<Navigate to="/login" replace />} />
                  <Route path="*" element={<Navigate to="/login" replace />} />
                  {/* {getKioskRoutes()} */}
                </>
              ) : (
                <>
                  {getFoodRoutes({})}
                  {/* The admin, director and kitchen pages only have sample
                      data. Add their routes again once they use the API. */}
                  {getBMRoutes({})}

                  <Route
                    path="*"
                    element={<Navigate to={homePage()} replace />}
                  />
                </>
              )}
            </Routes>
            <SessionExpiryListener />
            <Toaster richColors />
          </FoodOrderProvider>
        </ThemeProvider>
      </BrowserRouter>
    </Provider>
  );
}
