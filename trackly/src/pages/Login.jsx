import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import "./PublicLanding.css";

function Login({
  onClose,
  onSwitchToRegister,
  onLoginSuccess,
}) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.post("login/", {
        email: email.trim().toLowerCase(),
        password,
      });

      const token = response.data.token;

      if (!token) {
        throw new Error(
          "Login succeeded, but no authentication token was returned."
        );
      }

      // Save authentication token.
      localStorage.setItem("trackly-token", token);

      // Save logged-in user information.
      localStorage.setItem(
        "trackly-current-user",
        JSON.stringify(response.data.user)
      );

      // Notify App.jsx about successful login.
      if (onLoginSuccess) {
        onLoginSuccess(response.data.user);
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      console.error("Login error:", err);
      console.error("Server response:", err.response?.data);

      setError(
        err.response?.data?.error ||
          err.message ||
          "Login failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="auth-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        className="auth-modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
      >
        <button
          type="button"
          className="auth-modal-close"
          onClick={onClose}
          aria-label="Close login"
        >
          ×
        </button>

        <form className="auth-card" onSubmit={handleLogin}>
          <h2 id="login-title">Welcome to Trackly</h2>
          <p>Log in to manage your expenses.</p>

          {error && (
            <p className="auth-error">{error}</p>
          )}

          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            autoComplete="email"
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Logging in..." : "Login"}
          </button>

          <p>
            Don't have an account?{" "}
            <button
              type="button"
              onClick={onSwitchToRegister}
              className="auth-switch-button"
            >
              Register
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}

export default Login;