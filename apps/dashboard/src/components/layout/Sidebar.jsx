import { NavLink } from "react-router-dom";

const navigationGroups = [
  {
    section: "WORKSPACE",
    items: [
      { label: "Overview", path: "/dashboard", icon: "◫" },
      { label: "Projects", path: "/dashboard/projects", icon: "▦" },
      { label: "API Routes", path: "/dashboard/routes", icon: "⇄" },
      { label: "API Keys", path: "/dashboard/api-keys", icon: "⌘" },
      { label: "Analytics", path: "/dashboard/analytics", icon: "◷" },
      { label: "Documentation", path: "/dashboard/documentation", icon: "▤" },
    ],
  },
];

function Sidebar({ collapsed = false, mobileOpen = false, onNavigate }) {
  return (
    <>
      {mobileOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={onNavigate}
        />
      )}

      <aside
        className={[
          "sidebar",
          collapsed ? "sidebar-collapsed" : "",
          mobileOpen ? "sidebar-mobile-open" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="workspace-switcher">
          <div className="workspace-icon">G</div>

          {!collapsed && (
            <>
              <div className="workspace-details">
                <strong>AI GatewayOps</strong>
                <small>Developer workspace</small>
              </div>
              <span>⌄</span>
            </>
          )}
        </div>

        <nav aria-label="Main navigation">
          {navigationGroups.map((group) => (
            <div className="nav-group" key={group.section}>
              {!collapsed && <p className="nav-heading">{group.section}</p>}

              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/dashboard"}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `nav-item ${isActive ? "selected" : ""}`
                  }
                  onClick={onNavigate}
                >
                  <span className="nav-icon">{item.icon}</span>
                  {!collapsed && <span>{item.label}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          {!collapsed && (
            <div className="profile">
              <div className="avatar">G</div>
              <div>
                <strong>AI GatewayOps</strong>
                <small>Developer workspace</small>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
