import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import {
  apiRequest,
  clearAccessToken,
  refreshAccessToken,
  setAccessToken,
} from "../services/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore an existing session when the application starts.
  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      try {
        const session = await refreshAccessToken();

        if (mounted) {
          setUser(session.user);
        }
      } catch {
        clearAccessToken();

        if (mounted) {
          setUser(null);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      mounted = false;
    };
  }, []);

  // Login using email and password.
  const login = useCallback(async (credentials) => {
    const response = await apiRequest("auth/login", {
      method: "POST",
      body: credentials,
      auth: false,
    });

    const { user: loggedInUser, accessToken } = response.data;

    setAccessToken(accessToken);
    setUser(loggedInUser);

    return loggedInUser;
  }, []);

  // Register a new account.
  const register = useCallback(async (details) => {
    const response = await apiRequest("auth/register", {
      method: "POST",
      body: details,
      auth: false,
    });

    return response.data.user;
  }, []);

  // Logout and clear local authentication state.
  const logout = useCallback(async () => {
    try {
      await apiRequest("auth/logout", {
        method: "POST",
        auth: false,
      });
    } finally {
      clearAccessToken();
      setUser(null);
    }
  }, []);

  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user),
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Convenient hook for consuming authentication state.
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
