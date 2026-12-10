import { useState } from "react";
import { Outlet } from "react-router-dom";

import Sidebar from "./Sidebar.jsx";
import Topbar from "./Topbar.jsx";
import { useTheme } from "../../context/ThemeContext.jsx";

function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { theme } = useTheme();

  function handleMenuClick() {
    if (window.innerWidth <= 768) {
      setMobileOpen((current) => !current);
    } else {
      setCollapsed((current) => !current);
    }
  }

  function closeMobileMenu() {
    setMobileOpen(false);
  }

  return (
    <div className={`app theme-${theme}`}>
      <Topbar onMenuClick={handleMenuClick} />

      <div className="workspace">
        <Sidebar
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          onNavigate={closeMobileMenu}
        />

        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
