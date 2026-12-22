
import React, { useCallback, useEffect, useState } from "react";

import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";

import Sidebar from "./components/sidebar";
import Navbar from "./components/Navbar";
import api from "./api";

import Dashboard from "./pages/Dashboard";
import Expenses from "./pages/Expenses";
import AddExpenses from "./pages/AddExpenses";
import Groups from "./pages/Groups";
import Budget from "./pages/Budget";
import Reports from "./pages/Reports";
import ScanReceipt from "./pages/ScanReceipt";
import Settings from "./pages/Settings";
import Profile from "./pages/Profile";
import GroupDetails from "./pages/GroupDetails";
import Notifications from "./pages/Notifications";

import Login from "./pages/Login";
import Register from "./pages/Register";

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.notifications)) return data.notifications;
  return [];
}

function getCurrentMonth() {
  const now = new Date();

  return {
    month: `${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}`,
  };
}

function isCurrentMonth(dateValue) {
  if (!dateValue) return false;

  const date = new Date(
    `${String(dateValue).slice(0, 10)}T12:00:00`
  );

  const now = new Date();

  return (
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
}

function getGroupId(expense) {
  if (expense.group && typeof expense.group === "object") {
    return expense.group.id ?? null;
  }

  return expense.group ?? expense.group_id ?? expense.groupId ?? null;
}

function getUserId(expense) {
  return (
    expense.user_id ??
    expense.userId ??
    (typeof expense.user === "object"
      ? expense.user?.id
      : expense.user) ??
    ""
  );
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      return null;
    }
  });

  const [authModal, setAuthModal] = useState(null);
  const [popupNotification, setPopupNotification] = useState(null);

  const userId =
    currentUser?.id != null ? String(currentUser.id) : "";

  const isAuthenticated = Boolean(userId);

  // Synchronize the logged-in user across the application.
  useEffect(() => {
    function syncUser() {
      try {
        const user = JSON.parse(
          localStorage.getItem("trackly-current-user") || "null"
        );

        setCurrentUser(user);
      } catch {
        setCurrentUser(null);
      }
    }

    window.addEventListener("storage", syncUser);
    window.addEventListener("trackly-user-changed", syncUser);

    return () => {
      window.removeEventListener("storage", syncUser);
      window.removeEventListener("trackly-user-changed", syncUser);
    };
  }, []);

  // Handle Login and Register popup routes.
  useEffect(() => {
    const path = location.pathname;

    if (isAuthenticated) {
      setAuthModal(null);

      if (
        path === "/" ||
        path === "/login" ||
        path === "/register"
      ) {
        navigate("/dashboard", { replace: true });
      }

      return;
    }

    if (path === "/login") {
      setAuthModal("login");
      return;
    }

    if (path === "/register") {
      setAuthModal("register");
      return;
    }

    // Protect private pages while logged out.
    if (
      path !== "/dashboard" &&
      path !== "/"
    ) {
      setAuthModal("login");
      navigate("/dashboard", { replace: true });
    }
  }, [location.pathname, isAuthenticated, navigate]);

  // Called after successful login.
  function handleLoginSuccess(user) {
    localStorage.setItem(
      "trackly-current-user",
      JSON.stringify(user)
    );

    setCurrentUser(user);
    setAuthModal(null);

    // Tell Dashboard and other components to reload account data.
    window.dispatchEvent(new Event("trackly-user-changed"));

    navigate("/dashboard", { replace: true });
  }

  // Open Login popup.
  function openLogin() {
    setAuthModal("login");
  }

  // Open Register popup.
  function openRegister() {
    setAuthModal("register");
  }

  // Close Login/Register popup.
  function closeAuthModal() {
    setAuthModal(null);
    navigate("/dashboard", { replace: true });
  }

  // Logout from either Navbar or Sidebar.
  function handleLogout() {
    localStorage.removeItem("trackly-current-user");
    localStorage.removeItem("trackly-token");

    setCurrentUser(null);
    setAuthModal(null);
    setPopupNotification(null);

    // Update Dashboard and all account-dependent components.
    window.dispatchEvent(new Event("trackly-user-changed"));

    navigate("/dashboard", { replace: true });
  }

  // Check budget limits and create notifications.
  const checkBudgetsAndNotifications = useCallback(async () => {
    if (!userId) return;

    const monthInfo = getCurrentMonth();

    const personalBudgetKey =
      `trackly-personal-budget-${userId}`;

    const personalBudget = Number(
      localStorage.getItem(personalBudgetKey) ??
      localStorage.getItem("trackly-personal-budget") ??
      0
    );

    try {
      const config = {
        params: { user_id: userId },
      };

      const [expensesResult, groupsResult] =
        await Promise.allSettled([
          api.get("expenses/", config),
          api.get("groups/", config),
        ]);

      if (expensesResult.status === "fulfilled") {
        const expenses = getList(expensesResult.value.data);

        // Personal spending includes personal expenses and
        // the user's share of group expenses.
        const personalSpent = expenses.reduce(
          (total, expense) => {
            if (!isCurrentMonth(expense.date)) return total;

            const groupId = getGroupId(expense);

            if (groupId == null) {
              if (String(getUserId(expense)) === userId) {
                return total + (Number(expense.amount) || 0);
              }

              return total;
            }

            return total + (Number(expense.user_share) || 0);
          },
          0
        );

        if (
          personalBudget > 0 &&
          personalSpent > personalBudget
        ) {
          try {
            await api.post("notifications/check-budget/", {
              budget_type: "personal",
              budget: personalBudget,
              spent: personalSpent,
              month: monthInfo.month,
            });
          } catch (error) {
            console.error(
              "Personal budget alert failed:",
              error.response?.data || error.message
            );
          }
        }

        // Check each group's budget.
        if (groupsResult.status === "fulfilled") {
          const groups = getList(groupsResult.value.data);

          for (const group of groups) {
            const budget = Number(group.budget) || 0;

            if (budget <= 0) continue;

            const groupSpent = expenses.reduce(
              (total, expense) => {
                if (
                  String(getGroupId(expense)) !==
                    String(group.id) ||
                  !isCurrentMonth(expense.date)
                ) {
                  return total;
                }

                return total + (Number(expense.amount) || 0);
              },
              0
            );

            if (groupSpent > budget) {
              try {
                await api.post(
                  "notifications/check-budget/",
                  {
                    budget_type: "group",
                    group_id: group.id,
                    budget,
                    spent: groupSpent,
                    month: monthInfo.month,
                  }
                );
              } catch (error) {
                console.error(
                  `Group budget alert failed for ${group.name}:`,
                  error.response?.data || error.message
                );
              }
            }
          }
        }
      } else {
        console.error(
          "Could not load expenses for budget checks:",
          expensesResult.reason?.response?.data ||
            expensesResult.reason?.message
        );
      }
    } catch (error) {
      console.error(
        "Budget notification check failed:",
        error.response?.data || error.message
      );
    }

    // Fetch unread notifications after checking the budgets.
    try {
      const response = await api.get("notifications/");
      const notifications = getList(response.data);

      const unread = notifications.filter(
        (item) => !item.is_read
      );

      const dismissedKey =
        `trackly-dismissed-alerts-${userId}`;

      let dismissedIds = [];

      try {
        dismissedIds = JSON.parse(
          localStorage.getItem(dismissedKey) || "[]"
        );
      } catch {
        dismissedIds = [];
      }

      const dismissed = new Set(
        dismissedIds.map(String)
      );

      const nextPopup = unread.find(
        (item) => !dismissed.has(String(item.id))
      );

      setPopupNotification((previous) => {
        if (
          previous &&
          unread.some(
            (item) =>
              String(item.id) === String(previous.id)
          )
        ) {
          return previous;
        }

        return nextPopup || null;
      });
    } catch (error) {
      console.error(
        "Could not load notifications:",
        error.response?.data || error.message
      );
    }
  }, [userId]);

  // Run budget checks every 20 seconds.
  useEffect(() => {
    if (!isAuthenticated) {
      setPopupNotification(null);
      return;
    }

    checkBudgetsAndNotifications();

    const intervalId = window.setInterval(
      checkBudgetsAndNotifications,
      20000
    );

    return () => window.clearInterval(intervalId);
  }, [isAuthenticated, checkBudgetsAndNotifications]);

  // NEW: Immediately check budgets after a new expense is saved.
  useEffect(() => {
    if (!isAuthenticated) return;

    function handleBudgetCheck() {
      checkBudgetsAndNotifications();
    }

    window.addEventListener(
      "trackly-budget-check",
      handleBudgetCheck
    );

    return () => {
      window.removeEventListener(
        "trackly-budget-check",
        handleBudgetCheck
      );
    };
  }, [isAuthenticated, checkBudgetsAndNotifications]);

  // Dismiss notification popup.
  function dismissPopup() {
    if (!popupNotification || !userId) {
      setPopupNotification(null);
      return;
    }

    const dismissedKey =
      `trackly-dismissed-alerts-${userId}`;

    let dismissedIds = [];

    try {
      dismissedIds = JSON.parse(
        localStorage.getItem(dismissedKey) || "[]"
      );
    } catch {
      dismissedIds = [];
    }

    const id = String(popupNotification.id);

    if (!dismissedIds.map(String).includes(id)) {
      dismissedIds.push(id);
    }

    localStorage.setItem(
      dismissedKey,
      JSON.stringify(dismissedIds)
    );

    setPopupNotification(null);
  }

  // Mark notification as read.
  async function markPopupAsRead() {
    if (!popupNotification) return;

    try {
      await api.post(
        `notifications/${popupNotification.id}/read/`
      );

      const dismissedKey =
        `trackly-dismissed-alerts-${userId}`;

      let dismissedIds = [];

      try {
        dismissedIds = JSON.parse(
          localStorage.getItem(dismissedKey) || "[]"
        );
      } catch {
        dismissedIds = [];
      }

      dismissedIds.push(String(popupNotification.id));

      localStorage.setItem(
        dismissedKey,
        JSON.stringify([
          ...new Set(dismissedIds.map(String)),
        ])
      );

      setPopupNotification(null);
      await checkBudgetsAndNotifications();
    } catch (error) {
      console.error(
        "Could not mark notification as read:",
        error.response?.data || error.message
      );
    }
  }

  return (
    <div className="app">
      {/* Sidebar */}
      <Sidebar
        isAuthenticated={isAuthenticated}
        onLogin={openLogin}
        onRegister={openRegister}
        onLogout={handleLogout}
      />

      <div className="main">
        {/* Navbar */}
        <Navbar />

        {/* Budget notification popup */}
        {isAuthenticated && popupNotification && (
          <div
            role="alert"
            aria-live="assertive"
            style={{
              position: "fixed",
              top: "82px",
              right: "24px",
              width: "min(390px, calc(100vw - 32px))",
              boxSizing: "border-box",
              padding: "18px",
              borderRadius: "12px",
              background: "#fff7ed",
              color: "#7c2d12",
              border: "1px solid #fdba74",
              boxShadow: "0 8px 30px rgba(0,0,0,0.22)",
              zIndex: 10000,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                alignItems: "flex-start",
              }}
            >
              <strong>{popupNotification.title}</strong>

              <button
                type="button"
                onClick={dismissPopup}
                aria-label="Dismiss notification"
                style={{
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  fontSize: "20px",
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>

            <p style={{ margin: "12px 0" }}>
              {popupNotification.message}
            </p>

            <button
              type="button"
              onClick={markPopupAsRead}
            >
              Mark as read
            </button>
          </div>
        )}

        <main className="page-content">
          <Routes>
            <Route
              path="/"
              element={
                <Navigate to="/dashboard" replace />
              }
            />

            {/* Dashboard is visible to everyone. */}
            <Route
              path="/dashboard"
              element={<Dashboard />}
            />

            {/* Private modules. */}
            <Route
              path="/expenses"
              element={
                isAuthenticated
                  ? <Expenses />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/addexpenses"
              element={
                isAuthenticated
                  ? <AddExpenses />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/add-expense"
              element={
                isAuthenticated
                  ? <AddExpenses />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/groups"
              element={
                isAuthenticated
                  ? <Groups />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/groups/:id"
              element={
                isAuthenticated
                  ? <GroupDetails />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/budget"
              element={
                isAuthenticated
                  ? <Budget />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/reports"
              element={
                isAuthenticated
                  ? <Reports />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/scan-receipt"
              element={
                isAuthenticated
                  ? <ScanReceipt />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/settings"
              element={
                isAuthenticated
                  ? <Settings />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/profile"
              element={
                isAuthenticated
                  ? <Profile />
                  : <Navigate to="/dashboard" replace />
              }
            />

            <Route
              path="/notifications"
              element={
                isAuthenticated
                  ? <Notifications />
                  : <Navigate to="/dashboard" replace />
              }
            />

            {/* Login and Register are popup routes. */}
            <Route path="/login" element={null} />
            <Route path="/register" element={null} />

            <Route
              path="*"
              element={
                <Navigate to="/dashboard" replace />
              }
            />
          </Routes>
        </main>
      </div>

      {/* Login popup */}
      {!isAuthenticated && authModal === "login" && (
        <Login
          onClose={closeAuthModal}
          onSwitchToRegister={openRegister}
          onLoginSuccess={handleLoginSuccess}
        />
      )}

      {/* Register popup */}
      {!isAuthenticated && authModal === "register" && (
        <Register
          onClose={closeAuthModal}
          onSwitchToLogin={openLogin}
          onRegisterSuccess={() => {
            setAuthModal("login");
            alert(
              "Registration successful! Please log in."
            );
          }}
        />
      )}
    </div>
  );
}

export default App;
