import { Navigate, Route, Routes } from "react-router-dom";

import "./styles/global.css";

import ProtectedRoute from "./components/common/ProtectedRoute.jsx";
import DashboardLayout from "./components/layout/DashboardLayout.jsx";

import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Overview from "./pages/Overview.jsx";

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
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Protected dashboard routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Overview />} />

          <Route path="projects" element={<ComingSoon title="Projects" />} />

          <Route path="routes" element={<ComingSoon title="API Routes" />} />

          <Route path="api-keys" element={<ComingSoon title="API Keys" />} />

          <Route path="analytics" element={<ComingSoon title="Analytics" />} />
        </Route>
      </Route>

      {/* Default and unknown routes */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default App;
