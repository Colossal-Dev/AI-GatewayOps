import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { useAuth } from "../../context/AuthContext.jsx";
import { useTheme } from "../../context/ThemeContext.jsx";

function Topbar({ onMenuClick }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const initials = user?.fullName
    ? user.fullName
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "U";

  async function handleLogout() {
    try {
      await logout();
      toast.success("Logged out successfully!");
    } catch (err) {
      toast.error(err.message || "Unable to complete logout.");
    } finally {
      navigate("/login", { replace: true });
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-button menu-button"
          onClick={onMenuClick}
          aria-label="Toggle navigation"
        >
          ☰
        </button>

        <div className="brand">
          <div className="brand-logo">G</div>
          <span>
            AI Gateway<span className="brand-highlight">Ops</span>
          </span>
        </div>
      </div>

      <div className="topbar-actions">
        <button
          className="icon-button theme-toggle"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          title="Change theme"
        >
          {theme === "light" ? "☾" : "☀"}
        </button>

        <div className="profile-menu">
          <div className="avatar">{initials}</div>

          <span className="profile-name">
            {user?.fullName || user?.email || "Developer"}
          </span>

          <button
            className="logout-button"
            onClick={handleLogout}
            type="button"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}

export default Topbar;
