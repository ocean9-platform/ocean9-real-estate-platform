import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./styles.css";
import { AuthProvider } from "./lib/auth";
import { UiProvider } from "./lib/ui";
import PublicLayout from "./components/PublicLayout";
import ConsoleLayout, { ConsoleHome } from "./components/ConsoleLayout";
import Home from "./pages/public/Home";
import Search from "./pages/public/Search";
import PropertyDetail from "./pages/public/PropertyDetail";
import PhoneAuth from "./pages/public/PhoneAuth";
import StaffLogin from "./pages/public/StaffLogin";
import { PostProperty, Requirement } from "./pages/public/Forms";
import { Account, Legal, Shortlist } from "./pages/public/Account";
import Dashboard from "./pages/console/Dashboard";
import { LeadDetail, Leads } from "./pages/console/Leads";
import { CustomerDetail, Customers } from "./pages/console/Customers";
import { PropertyDetail as ConsoleProperty, Properties } from "./pages/console/Properties";
import { DealDetail, Deals, Tasks } from "./pages/console/TasksDeals";
import Admin from "./pages/console/Admin";

/** All routes live here. Public site on "/", internal console under "/console". */
function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="search" element={<Search />} />
        <Route path="property/:id" element={<PropertyDetail />} />
        <Route path="login" element={<PhoneAuth />} />
        <Route path="signup" element={<PhoneAuth signup />} />
        <Route path="staff" element={<StaffLogin />} />
        <Route path="post" element={<PostProperty />} />
        <Route path="requirement" element={<Requirement />} />
        <Route path="shortlist" element={<Shortlist />} />
        <Route path="account" element={<Account />} />
        <Route path="legal/:page" element={<Legal />} />
      </Route>
      <Route path="console" element={<ConsoleLayout />}>
        <Route index element={<ConsoleHome dashboard={<Dashboard />} />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="leads" element={<Leads />} />
        <Route path="leads/:id" element={<LeadDetail />} />
        <Route path="customers" element={<Customers />} />
        <Route path="customers/:id" element={<CustomerDetail />} />
        <Route path="properties" element={<Properties />} />
        <Route path="properties/:id" element={<ConsoleProperty />} />
        <Route path="deals" element={<Deals />} />
        <Route path="deals/:id" element={<DealDetail />} />
        <Route path="admin" element={<Admin />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <UiProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </UiProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}
