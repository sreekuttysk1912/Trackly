
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function Dashboard() {
  const navigate = useNavigate();

  const [expenses, setExpenses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadDashboard = async () => {
    let user = null;

    try {
      user = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      user = null;
    }

    // Logged out: clear all account-specific dashboard information.
    if (!user?.id) {
      setCurrentUser(null);
      setExpenses([]);
      setGroups([]);
      setLoadError("");
      setLoading(false);
      return;
    }

    setCurrentUser(user);
    setLoading(true);
    setLoadError("");

    try {
      const [expenseResponse, groupResponse] = await Promise.all([
        api.get("expenses/", {
          params: { user_id: String(user.id) },
        }),
        api.get("groups/", {
          params: { user_id: String(user.id) },
        }),
      ]);

      const getList = (response) => {
        const data = response.data;

        if (Array.isArray(data)) return data;
        if (Array.isArray(data?.results)) return data.results;

        return [];
      };

      const expenseData = getList(expenseResponse).map((expense) => ({
        ...expense,
        groupId: expense.groupId ?? expense.group ?? null,
      }));

      const groupData = getList(groupResponse).map((group) => ({
        ...group,
        budget: Number(group.budget) || 0,
        spent: Number(group.spent) || 0,
        members: Array.isArray(group.members) ? group.members : [],
      }));

      // Avoid showing results if the account changed while loading.
      const latestUser = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );

      if (String(latestUser?.id) !== String(user.id)) {
        return;
      }

      setCurrentUser(user);
      setExpenses(expenseData);
      setGroups(groupData);
      setLoadError("");
    } catch (error) {
      console.error(
        "Unable to load dashboard data:",
        error.response?.data || error
      );

      setExpenses([]);
      setGroups([]);
      setLoadError(
        "Unable to load dashboard data. Check that Django and the API are running."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();

    // Refresh the Dashboard after login or logout.
    const handleUserChange = () => {
      loadDashboard();
    };

    const handleFocus = () => {
      loadDashboard();
    };

    window.addEventListener("trackly-user-changed", handleUserChange);
    window.addEventListener("storage", handleUserChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("trackly-user-changed", handleUserChange);
      window.removeEventListener("storage", handleUserChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  const isAuthenticated = Boolean(currentUser?.id);

  const money = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const parseExpenseDate = (value) => {
    if (!value) return null;

    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const date = new Date(year, month, day);

      return date.getFullYear() === year &&
        date.getMonth() === month &&
        date.getDate() === day
        ? date
        : null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const isGroupExpense = (expense) =>
    expense.groupId !== null &&
    expense.groupId !== undefined &&
    expense.groupId !== "";

  const getUserAmount = (expense) => {
    if (!isGroupExpense(expense)) {
      return Number(expense.amount) || 0;
    }

    return Number(expense.user_share) || 0;
  };

  const visibleExpenses = useMemo(
    () =>
      expenses.filter((expense) => {
        if (!isGroupExpense(expense)) return true;

        return groups.some(
          (group) => String(group.id) === String(expense.groupId)
        );
      }),
    [expenses, groups]
  );

  const personalExpenses = visibleExpenses.filter(
    (expense) => !isGroupExpense(expense)
  );

  const groupExpenses = visibleExpenses.filter(
    (expense) => isGroupExpense(expense)
  );

  const monthlyExpenses = useMemo(
    () =>
      visibleExpenses.filter((expense) => {
        const date = parseExpenseDate(expense.date);

        return (
          date &&
          date.getMonth() === currentMonth &&
          date.getFullYear() === currentYear
        );
      }),
    [visibleExpenses, currentMonth, currentYear]
  );

  const sumUserAmounts = (list) =>
    list.reduce((sum, expense) => sum + getUserAmount(expense), 0);

  const personalTotal = sumUserAmounts(personalExpenses);
  const groupTotal = sumUserAmounts(groupExpenses);
  const totalExpenses = personalTotal + groupTotal;
  const thisMonthTotal = sumUserAmounts(monthlyExpenses);

  const monthlyBudget = groups.reduce(
    (sum, group) => sum + (Number(group.budget) || 0),
    0
  );

  const getGroupSpent = (group) => {
    const expenseTotal = expenses
      .filter(
        (expense) =>
          isGroupExpense(expense) &&
          String(expense.groupId) === String(group.id)
      )
      .reduce(
        (sum, expense) => sum + (Number(expense.amount) || 0),
        0
      );

    return Math.max(Number(group.spent) || 0, expenseTotal);
  };

  const totalGroupSpent = groups.reduce(
    (sum, group) => sum + getGroupSpent(group),
    0
  );

  const budgetPercentage =
    monthlyBudget > 0
      ? Math.round((totalGroupSpent / monthlyBudget) * 100)
      : 0;

  const budgetRemaining = monthlyBudget - totalGroupSpent;

  const categoryData = useMemo(() => {
    const totals = {};

    monthlyExpenses.forEach((expense) => {
      const category = expense.category || "Other";
      totals[category] =
        (totals[category] || 0) + getUserAmount(expense);
    });

    return Object.entries(totals)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [monthlyExpenses]);

  const maxCategoryAmount = Math.max(
    ...categoryData.map((item) => item.amount),
    1
  );

  const recentExpenses = [...visibleExpenses]
    .sort((a, b) => {
      const dateA = parseExpenseDate(a.date)?.getTime() || 0;
      const dateB = parseExpenseDate(b.date)?.getTime() || 0;

      return dateB - dateA || Number(b.id || 0) - Number(a.id || 0);
    })
    .slice(0, 5);

  const getGroupName = (groupId) => {
    if (groupId === null || groupId === undefined || groupId === "") {
      return "Personal";
    }

    const group = groups.find(
      (item) => String(item.id) === String(groupId)
    );

    return group ? group.name : "Group expense";
  };

  const currentMonthName = now.toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const handleGetStarted = () => {
    navigate("/login");
  };

  return (
    <div className="dashboard dashboard-modern trackly-dashboard">
      {/* Dashboard heading */}
      <section className="dashboard-hero">
        <div>
          <span className="dashboard-eyebrow">
            <i className="bi bi-grid-1x2-fill"></i> YOUR FINANCE OVERVIEW
          </span>

          <h1>
            {isAuthenticated
              ? `Good ${
                  now.getHours() < 12
                    ? "Morning"
                    : now.getHours() < 17
                    ? "Afternoon"
                    : "Evening"
                }, ${currentUser.name || "User"} 👋`
              : "Welcome to Trackly 👋"}
          </h1>

          <p>
            {isAuthenticated
              ? "Stay on top of your personal and group expenses and make every rupee count."
              : "Manage your personal and group expenses easily."}
          </p>

          <span className="dashboard-date">
            <i className="bi bi-calendar3"></i> {currentMonthName}
          </span>
        </div>
      </section>

      {loadError && isAuthenticated && (
        <div className="dashboard-empty-state" role="alert">
          <p>{loadError}</p>
          <button type="button" onClick={loadDashboard}>
            Try Again
          </button>
        </div>
      )}

      {/* Total expenses */}
      <section className="summary-grid dashboard-summary-grid">
        <div className="summary-card dashboard-stat-card">
          <div className="summary-icon expense">
            <i className="bi bi-arrow-up-right"></i>
          </div>

          <div className="dashboard-stat-content">
            <p>My Total Expenses</p>
            <h2>{loading ? "Loading..." : money(totalExpenses)}</h2>

            <span className="negative">
              <i className="bi bi-receipt"></i> Personal + my group shares
            </span>

            <small>
              Personal: {money(personalTotal)} · My group shares:{" "}
              {money(groupTotal)}
            </small>
          </div>
        </div>
      </section>

      <section className="dashboard-grid dashboard-modern-grid">
        {/* Spending by category */}
        <div className="dashboard-card dashboard-panel spending-card">
          <div className="card-header">
            <div>
              <h3>Spending by Category</h3>
              <p>Your spending breakdown for {currentMonthName}</p>
            </div>

            <span className="dashboard-panel-icon">
              <i className="bi bi-bar-chart-line"></i>
            </span>
          </div>

          {loading ? (
            <div className="dashboard-empty-state">
              <p>Loading expenses...</p>
            </div>
          ) : categoryData.length > 0 ? (
            <div className="dashboard-category-chart">
              {categoryData.map((item, index) => (
                <div className="dashboard-chart-row" key={item.name}>
                  <div className="dashboard-chart-label">
                    <span
                      className={`dashboard-category-marker marker-${index}`}
                    ></span>
                    <span>{item.name}</span>
                    <strong>{money(item.amount)}</strong>
                  </div>

                  <div className="dashboard-chart-track">
                    <div
                      className={`dashboard-chart-fill fill-${index}`}
                      style={{
                        width: `${Math.max(
                          (item.amount / maxCategoryAmount) * 100,
                          3
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>
              ))}

              <div className="dashboard-chart-footer">
                <span>My total this month</span>
                <strong>{money(thisMonthTotal)}</strong>
              </div>
            </div>
          ) : (
            <div className="dashboard-empty-state">
              <div className="dashboard-empty-icon">
                <i className="bi bi-bar-chart"></i>
              </div>
              <h4>No spending data yet</h4>
              <p>
                {isAuthenticated
                  ? "Add an expense dated this month to see your category breakdown."
                  : "Your spending by category will appear here after you log in and add expenses."}
              </p>
              <button
                type="button"
                onClick={
                  isAuthenticated
                    ? () => navigate("/addexpenses")
                    : handleGetStarted
                }
              >
                {isAuthenticated ? "Add your first expense" : "Login"}
              </button>
            </div>
          )}
        </div>

        {/* Group budget */}
        <div className="dashboard-card dashboard-panel">
          <div className="card-header">
            <div>
              <h3>Group Budget</h3>
              <p>Full spending across your groups</p>
            </div>

            <span className="dashboard-panel-icon">
              <i className="bi bi-piggy-bank"></i>
            </span>
          </div>

          {loading ? (
            <div className="dashboard-empty-state">
              <p>Loading group budget...</p>
            </div>
          ) : groups.length > 0 ? (
            <>
              <div className="dashboard-budget-total">
                {money(totalGroupSpent)}
              </div>

              <p className="dashboard-budget-caption">
                spent out of {money(monthlyBudget)}
              </p>

              <div
                className="budget-progress dashboard-budget-progress"
                role="progressbar"
                aria-valuenow={Math.min(budgetPercentage, 100)}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-label="Group budget used"
              >
                <div
                  className={`progress-bar ${
                    budgetPercentage > 100 ? "dashboard-over-budget" : ""
                  }`}
                  style={{
                    width: `${Math.min(budgetPercentage, 100)}%`,
                  }}
                ></div>
              </div>

              <div className="budget-info dashboard-budget-info">
                <span>{budgetPercentage}% used</span>
                <strong className={budgetRemaining < 0 ? "negative" : ""}>
                  {budgetRemaining < 0
                    ? `${money(Math.abs(budgetRemaining))} over`
                    : `${money(budgetRemaining)} left`}
                </strong>
              </div>

              {budgetPercentage >= 100 && monthlyBudget > 0 && (
                <div className="dashboard-budget-alert">
                  <i className="bi bi-exclamation-triangle-fill"></i>{" "}
                  {budgetPercentage > 100
                    ? "You have exceeded your combined group budget."
                    : "You have used your entire combined group budget."}
                </div>
              )}

              <div className="dashboard-budget-link">
                <div>
                  <i className="bi bi-people"></i>{" "}
                  <span>
                    {groups.length} group{groups.length === 1 ? "" : "s"}
                  </span>
                </div>

                <button type="button" onClick={() => navigate("/budget")}>
                  View Budget <i className="bi bi-arrow-right"></i>
                </button>
              </div>

              <div className="dashboard-group-breakdown">
                <h4>Group breakdown</h4>

                {groups.map((group) => {
                  const groupSpent = getGroupSpent(group);
                  const groupBudget = Number(group.budget) || 0;

                  const groupPercent =
                    groupBudget > 0
                      ? Math.round((groupSpent / groupBudget) * 100)
                      : 0;

                  return (
                    <div
                      className="dashboard-group-budget-row"
                      key={group.id}
                    >
                      <div className="dashboard-chart-label">
                        <span>{group.name || "Unnamed group"}</span>
                        <strong>{money(groupSpent)}</strong>
                      </div>

                      <div className="dashboard-chart-track">
                        <div
                          className={`dashboard-chart-fill ${
                            groupPercent > 100 ? "dashboard-over-budget" : ""
                          }`}
                          style={{
                            width: `${Math.min(groupPercent, 100)}%`,
                          }}
                        ></div>
                      </div>

                      <small>
                        Budget: {money(groupBudget)} ·{" "}
                        {groupBudget - groupSpent < 0
                          ? `${money(groupSpent - groupBudget)} over`
                          : `${money(groupBudget - groupSpent)} remaining`}
                      </small>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="dashboard-empty-state">
              <div className="dashboard-empty-icon">
                <i className="bi bi-people"></i>
              </div>
              <h4>No groups found</h4>
              <p>
                {isAuthenticated
                  ? "Create a group or check your group membership to see its budget and shared expenses here."
                  : "Your group budgets and shared expenses will appear here after you log in."}
              </p>
              <button
                type="button"
                onClick={
                  isAuthenticated
                    ? () => navigate("/groups")
                    : handleGetStarted
                }
              >
                {isAuthenticated ? "View Groups" : "Login"}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Quick actions */}
      <section className="dashboard-quick-section">
        <div className="dashboard-section-title">
          <div>
            <h3>Quick Actions</h3>
            <p>Shortcuts to your most-used features</p>
          </div>
        </div>

        <div className="dashboard-quick-grid">
          <button
            type="button"
            className="dashboard-action-card"
            onClick={() =>
              navigate(isAuthenticated ? "/addexpenses" : "/login")
            }
          >
            <span className="dashboard-action-icon action-purple">
              <i className="bi bi-plus-circle"></i>
            </span>
            <span className="dashboard-action-text">
              <strong>Add Expense</strong>
              <small>Record a new transaction</small>
            </span>
            <i className="bi bi-arrow-up-right dashboard-action-arrow"></i>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() =>
              navigate(isAuthenticated ? "/scan-receipt" : "/login")
            }
          >
            <span className="dashboard-action-icon action-orange">
              <i className="bi bi-camera"></i>
            </span>
            <span className="dashboard-action-text">
              <strong>Scan Receipt</strong>
              <small>Extract details with OCR</small>
            </span>
            <i className="bi bi-arrow-up-right dashboard-action-arrow"></i>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() =>
              navigate(isAuthenticated ? "/groups" : "/login")
            }
          >
            <span className="dashboard-action-icon action-green">
              <i className="bi bi-people"></i>
            </span>
            <span className="dashboard-action-text">
              <strong>My Groups</strong>
              <small>Manage shared expenses</small>
            </span>
            <i className="bi bi-arrow-up-right dashboard-action-arrow"></i>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() =>
              navigate(isAuthenticated ? "/reports" : "/login")
            }
          >
            <span className="dashboard-action-icon action-blue">
              <i className="bi bi-graph-up-arrow"></i>
            </span>
            <span className="dashboard-action-text">
              <strong>View Reports</strong>
              <small>Understand your spending</small>
            </span>
            <i className="bi bi-arrow-up-right dashboard-action-arrow"></i>
          </button>
        </div>
      </section>

      {/* Recent transactions */}
      <section className="dashboard-card transactions-card dashboard-transactions-panel">
        <div className="card-header">
          <div>
            <h3>Recent Transactions</h3>
            <p>Your latest saved expenses</p>
          </div>

          <button
            type="button"
            className="view-all-btn"
            onClick={() =>
              navigate(isAuthenticated ? "/expenses" : "/login")
            }
          >
            View All <i className="bi bi-arrow-right"></i>
          </button>
        </div>

        {loading ? (
          <div className="dashboard-empty-state">
            <p>Loading transactions...</p>
          </div>
        ) : recentExpenses.length > 0 ? (
          <div className="dashboard-transaction-list">
            {recentExpenses.map((expense, index) => {
              const expenseDate = parseExpenseDate(expense.date);

              return (
                <div
                  className="transaction dashboard-transaction"
                  key={expense.id ?? `${expense.title}-${index}`}
                >
                  <div className="transaction-left">
                    <div className="transaction-icon dashboard-transaction-icon">
                      {expense.icon || "💰"}
                    </div>

                    <div className="dashboard-transaction-info">
                      <strong>{expense.title || "Untitled expense"}</strong>
                      <small>{expense.category || "Other"}</small>

                      {expense.paid_by && (
                        <small>Paid by: {expense.paid_by}</small>
                      )}

                      <span className="dashboard-transaction-group">
                        <i
                          className={
                            isGroupExpense(expense)
                              ? "bi bi-people"
                              : "bi bi-person"
                          }
                        ></i>{" "}
                        {getGroupName(expense.groupId)}
                      </span>
                    </div>
                  </div>

                  <div className="dashboard-transaction-right">
                    <strong className="expense-amount">
                      -{money(getUserAmount(expense))}
                    </strong>

                    <small>
                      {expenseDate
                        ? expenseDate.toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : "Date not set"}
                    </small>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="dashboard-empty-state">
            <div className="dashboard-empty-icon">
              <i className="bi bi-receipt"></i>
            </div>
            <h4>No transactions yet</h4>
            <p>
              {isAuthenticated
                ? "Your expenses will appear here after you add them."
                : "Log in and add expenses to see your recent transactions here."}
            </p>
            <button
              type="button"
              onClick={
                isAuthenticated
                  ? () => navigate("/addexpenses")
                  : handleGetStarted
              }
            >
              {isAuthenticated ? "Add an expense" : "Login"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default Dashboard;
