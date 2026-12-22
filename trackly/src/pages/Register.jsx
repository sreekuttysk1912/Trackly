import React, { useState } from "react";
import api from "../api";

function Register({
  onClose,
  onSwitchToLogin,
  onRegisterSuccess,
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await api.post("register/", {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      });

      // Do not log the user in automatically.
      // Ask the user to log in with the new account.
      if (onRegisterSuccess) {
        onRegisterSuccess();
      } else {
        alert("Registration successful! Please log in.");
      }
    } catch (err) {
      console.error("Registration error:", err);
      console.error("Server response:", err.response?.data);

      setError(
        err.response?.data?.error ||
          err.message ||
          "Registration failed. Please try again."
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
        aria-labelledby="register-title"
      >
        <button
          type="button"
          className="auth-modal-close"
          onClick={onClose}
          aria-label="Close registration"
        >
          ×
        </button>

        <form className="auth-card" onSubmit={handleRegister}>
          <h2 id="register-title">
            Create your Trackly account
          </h2>

          <p>
            Manage personal expenses and shared group spending.
          </p>

          {error && (
            <p className="auth-error">{error}</p>
          )}

          <label>Full Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name"
            autoComplete="name"
            required
          />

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
            placeholder="Create a password"
            minLength={6}
            autoComplete="new-password"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Registering..." : "Register"}
          </button>

          <p>
            Already registered?{" "}
            <button
              type="button"
              onClick={onSwitchToLogin}
              className="auth-switch-button"
            >
              Login
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}

export default Register;