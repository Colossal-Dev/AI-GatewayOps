import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";

function Login() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = location.state?.from?.pathname || "/dashboard";

  useEffect(() => {
    if (location.state?.message) {
      toast.success(location.state.message);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function handlePasswordKey(event) {
    setCapsLockOn(event.getModifierState("CapsLock"));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setSubmitting(true);

    try {
      await login(form);

      // Clear login form after successful authentication
      setForm({
        email: "",
        password: "",
      });

      setShowPassword(false);
      setCapsLockOn(false);

      toast.success("Login successful!");
      navigate(redirectTo, { replace: true });
    } catch (err) {
      toast.error(err.message || "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main className={`auth-page theme-${theme}`}>
      <section className="auth-card">
        <div className="auth-topbar">
          <Link to="/login" className="auth-brand">
            <div className="brand-logo">G</div>
            <span>
              AI Gateway<span className="brand-highlight">Ops</span>
            </span>
          </Link>

          <button
            type="button"
            className="auth-theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          >
            {theme === "light" ? "☾" : "☀"}
            <span>{theme === "light" ? "Dark" : "Light"}</span>
          </button>
        </div>

        <div className="auth-heading">
          <span className="auth-eyebrow">DEVELOPER CONSOLE</span>
          <h1>Welcome back</h1>
          <p>Sign in to manage your APIs, projects and gateway operations.</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="Enter your email"
              value={form.email}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  email: event.target.value,
                }))
              }
              autoComplete="off"
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="password">Password</label>

            <div className="password-input-wrapper">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={form.password}
                onChange={handleChange}
                onKeyDown={handlePasswordKey}
                onKeyUp={handlePasswordKey}
                onBlur={() => setCapsLockOn(false)}
                autoComplete="new-password"
                required
              />

              <button
                type="button"
                className="password-visibility"
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {capsLockOn && (
              <p className="caps-warning" role="status">
                Caps Lock is ON
              </p>
            )}
          </div>

          <button
            type="submit"
            className="primary-button auth-submit"
            disabled={submitting}
          >
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="auth-divider">
          <span>NEW TO GATEWAYOPS?</span>
        </div>

        <p className="auth-footer">
          Don't have an account? <Link to="/register">Create account</Link>
        </p>

        <p className="auth-security-note">
          Your credentials are protected by secure authentication.
        </p>
      </section>
    </main>
  );
}

export default Login;
