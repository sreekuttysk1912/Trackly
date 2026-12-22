import React, { useState, useEffect, useCallback } from "react";
import api from "../api";

function Settings() {
  const [theme, setTheme] = useState(
    () => localStorage.getItem("trackly-theme") || "light"
  );

  const [notifications, setNotifications] = useState(
    () => localStorage.getItem("trackly-notifications") !== "false"
  );

  const [expenseAlerts, setExpenseAlerts] = useState(
    () => localStorage.getItem("trackly-expense-alerts") !== "false"
  );

  const [budgetAlerts, setBudgetAlerts] = useState(
    () => localStorage.getItem("trackly-budget-alerts") !== "false"
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  // Apply the theme and keep the existing local preferences.
  useEffect(() => {
    localStorage.setItem("trackly-theme", theme);

    document.documentElement.setAttribute("data-theme", theme);
    document.body.setAttribute("data-theme", theme);

    window.dispatchEvent(
      new CustomEvent("trackly-theme-changed", {
        detail: { theme },
      })
    );
  }, [theme]);

  // Keep notification preferences available locally.
  useEffect(() => {
    localStorage.setItem(
      "trackly-notifications",
      String(notifications)
    );
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem(
      "trackly-expense-alerts",
      String(expenseAlerts)
    );
  }, [expenseAlerts]);

  useEffect(() => {
    localStorage.setItem(
      "trackly-budget-alerts",
      String(budgetAlerts)
    );
  }, [budgetAlerts]);

  // Load saved preferences from the Django database.
  useEffect(() => {
    let active = true;

    async function loadSettings() {
      const token = localStorage.getItem("trackly-token");

      if (!token) {
        if (active) {
          setMessage("Please log in to load your saved settings.");
          setMessageType("error");
          setLoading(false);
        }
        return;
      }

      try {
        const response = await api.get("settings/");
        const data = response.data;

        if (!active) return;

        if (data.theme === "light" || data.theme === "dark") {
          setTheme(data.theme);
        }

        if (typeof data.notifications === "boolean") {
          setNotifications(data.notifications);
        }

        if (typeof data.expense_alerts === "boolean") {
          setExpenseAlerts(data.expense_alerts);
        }

        if (typeof data.budget_alerts === "boolean") {
          setBudgetAlerts(data.budget_alerts);
        }

        setMessage("");
        setMessageType("");
      } catch (error) {
        console.error("Could not load settings:", error);
        console.error("Settings API response:", error.response?.data);

        if (active) {
          setMessage(
            error.response?.status === 401
              ? "Your login session is not authorized. Please log in again."
              : "Could not load saved settings. Your local preferences are still available."
          );
          setMessageType("error");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSettings();

    return () => {
      active = false;
    };
  }, []);

  // Save the complete preference set to Django.
  const saveSettings = useCallback(
    async (overrides = {}) => {
      const next = {
        theme,
        notifications,
        expense_alerts: expenseAlerts,
        budget_alerts: budgetAlerts,
        ...overrides,
      };

      setSaving(true);
      setMessage("");

      try {
        const response = await api.put("settings/", next);

        // Keep the UI synchronized with the saved response.
        if (response.data.theme === "light" ||
            response.data.theme === "dark") {
          setTheme(response.data.theme);
        }

        if (typeof response.data.notifications === "boolean") {
          setNotifications(response.data.notifications);
        }

        if (typeof response.data.expense_alerts === "boolean") {
          setExpenseAlerts(response.data.expense_alerts);
        }

        if (typeof response.data.budget_alerts === "boolean") {
          setBudgetAlerts(response.data.budget_alerts);
        }

        setMessage("Settings saved successfully.");
        setMessageType("success");
      } catch (error) {
        console.error("Could not save settings:", error);
        console.error("Settings API response:", error.response?.data);

        setMessage(
          error.response?.status === 401
            ? "Your session is not authorized. Please log in again."
            : "Could not save settings to the database. Please check the backend."
        );
        setMessageType("error");
      } finally {
        setSaving(false);
      }
    },
    [theme, notifications, expenseAlerts, budgetAlerts]
  );

  const handleThemeChange = (nextTheme) => {
    setTheme(nextTheme);
    saveSettings({ theme: nextTheme });
  };

  const handleNotificationsChange = (checked) => {
    setNotifications(checked);

    saveSettings({
      notifications: checked,
      expense_alerts: checked ? expenseAlerts : false,
      budget_alerts: checked ? budgetAlerts : false,
    });

    if (!checked) {
      setExpenseAlerts(false);
      setBudgetAlerts(false);
    }
  };

  const handleExpenseAlertsChange = (checked) => {
    setExpenseAlerts(checked);
    saveSettings({ expense_alerts: checked });
  };

  const handleBudgetAlertsChange = (checked) => {
    setBudgetAlerts(checked);
    saveSettings({ budget_alerts: checked });
  };

  return (
    <div className="settings-page">
      <div className="settings-header">
        <h2>Settings</h2>
        <p>Manage your Trackly preferences</p>
      </div>

      {message && (
        <p
          role="status"
          aria-live="polite"
          className={
            messageType === "error"
              ? "auth-error"
              : "settings-theme-status"
          }
        >
          {message}
        </p>
      )}

      {saving && (
        <p className="settings-theme-status" aria-live="polite">
          Saving settings...
        </p>
      )}

      {loading && (
        <p className="settings-theme-status" aria-live="polite">
          Loading your saved preferences...
        </p>
      )}

      {/* Appearance */}
      <div className="settings-card">
        <div className="settings-title">
          <span>🎨</span>
          <div>
            <h3>Appearance</h3>
            <p>Customize how Trackly looks.</p>
          </div>
        </div>

        <div className="theme-buttons">
          <button
            type="button"
            className={theme === "light" ? "theme-btn active" : "theme-btn"}
            onClick={() => handleThemeChange("light")}
            aria-pressed={theme === "light"}
            disabled={loading || saving}
          >
            ☀️ Light Mode
          </button>

          <button
            type="button"
            className={theme === "dark" ? "theme-btn active" : "theme-btn"}
            onClick={() => handleThemeChange("dark")}
            aria-pressed={theme === "dark"}
            disabled={loading || saving}
          >
            🌙 Dark Mode
          </button>
        </div>

        <p className="settings-theme-status" aria-live="polite">
          Current theme: {theme === "dark" ? "Dark" : "Light"}
        </p>
      </div>

      {/* Notifications */}
      <div className="settings-card">
        <div className="settings-title">
          <span>🔔</span>
          <div>
            <h3>Notifications</h3>
            <p>Manage your alerts and notification preferences.</p>
          </div>
        </div>

        <div className="settings-option">
          <div>
            <h4>Enable Notifications</h4>
            <p>Turn notifications on or off.</p>
          </div>

          <input
            type="checkbox"
            checked={notifications}
            disabled={loading || saving}
            onChange={(event) =>
              handleNotificationsChange(event.target.checked)
            }
            aria-label="Enable notifications"
          />
        </div>

        <div className="settings-option">
          <div>
            <h4>Expense Alerts</h4>
            <p>Choose whether to enable expense alerts.</p>
          </div>

          <input
            type="checkbox"
            checked={expenseAlerts}
            disabled={!notifications || loading || saving}
            onChange={(event) =>
              handleExpenseAlertsChange(event.target.checked)
            }
            aria-label="Enable expense alerts"
          />
        </div>

        <div className="settings-option">
          <div>
            <h4>Budget Alerts</h4>
            <p>Choose whether to enable budget alerts.</p>
          </div>

          <input
            type="checkbox"
            checked={budgetAlerts}
            disabled={!notifications || loading || saving}
            onChange={(event) =>
              handleBudgetAlertsChange(event.target.checked)
            }
            aria-label="Enable budget alerts"
          />
        </div>
      </div>

      {/* About Trackly */}
      <div className="settings-card">
        <div className="settings-title">
          <span>ℹ️</span>
          <div>
            <h3>About Trackly</h3>
            <p>Group expense tracking made simple.</p>
          </div>
        </div>

        <div className="settings-option">
          <span>Application</span>
          <strong>Trackly</strong>
        </div>

        <div className="settings-option">
          <span>Version</span>
          <strong>1.0.0</strong>
        </div>
      </div>
    </div>
  );
}

export default Settings;