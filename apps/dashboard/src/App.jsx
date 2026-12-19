import { Navigate, Route, Routes } from "react-router-dom";

import "./styles/global.css";

import ProtectedRoute from "./components/common/ProtectedRoute.jsx";
import DashboardLayout from "./components/layout/DashboardLayout.jsx";

import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Overview from "./pages/Overview.jsx";
import PublicRoute from "./components/common/PublicRoute.jsx";
import Projects from "./pages/Projects.jsx";
import ApiKeys from "./pages/ApiKeys.jsx";
import RoutesPage from "./pages/Routes.jsx";
import Analytics from "./pages/Analytics.jsx";
import Documentation from "./pages/Documentation.jsx";

function ComingSoon({ title }) {
  return (
    <div className="page-state">
      <h2>{title}</h2>
      <p>This section is under development.</p>
    </div>
  );
}

function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>

      {/* Protected dashboard routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Overview />} />

          <Route path="projects" element={<Projects />} />

          <Route path="routes" element={<RoutesPage />} />

          <Route path="api-keys" element={<ApiKeys />} />

          <Route path="analytics" element={<Analytics />} />

          <Route path="documentation" element={<Documentation />} />
        </Route>
      </Route>

      {/* Default and unknown routes */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default App;
