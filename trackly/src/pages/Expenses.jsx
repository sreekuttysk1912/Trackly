import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function Expenses() {
  const navigate = useNavigate();

  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const [personalBudget, setPersonalBudget] = useState("");
  const [budgetInput, setBudgetInput] = useState("");
  const [budgetMessage, setBudgetMessage] = useState("");

  const BUDGET_KEY = "trackly-personal-budget";

  // Load expenses for the logged-in user
  const loadExpenses = useCallback(async () => {
    let currentUser;

    try {
      currentUser = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      currentUser = null;
    }

    if (!currentUser?.id) {
      setExpenses([]);
      setError("Please log in to view your expenses.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await api.get("expenses/", {
        params: {
          user_id: String(currentUser.id),
        },
      });

      const data = Array.isArray(response.data)
        ? response.data
        : response.data?.results || [];

      setExpenses(data);
    } catch (err) {
      console.error(
        "Unable to load expenses:",
        err.response?.data || err
      );

      setExpenses([]);
      setError(
        "Could not load expenses. Please check that the Django server is running."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Load expenses and the saved personal budget
  useEffect(() => {
    loadExpenses();

    const savedBudget = localStorage.getItem(BUDGET_KEY);

    if (savedBudget !== null) {
      setPersonalBudget(savedBudget);
      setBudgetInput(savedBudget);
    }
  }, [loadExpenses]);

  // Format amounts in Indian currency style
  const formatAmount = (amount) =>
    Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  // Personal expense: count the full amount.
  // Group expense: count only this user's share.
  const getDisplayedAmount = (expense) => {
    if (expense.group) {
      return Number(expense.user_share || 0);
    }

    return Number(expense.amount || 0);
  };

  // Total of personal expenses and the user's group shares
  const totalAmount = expenses.reduce(
    (total, expense) => total + getDisplayedAmount(expense),
    0
  );

  // Get the current month and year
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  // Include both personal and group expenses from this month
  const currentMonthExpenses = expenses.filter((expense) => {
    if (!expense.date) {
      return false;
    }

    const expenseDate = new Date(
      `${String(expense.date).slice(0, 10)}T12:00:00`
    );

    return (
      !Number.isNaN(expenseDate.getTime()) &&
      expenseDate.getMonth() === currentMonth &&
      expenseDate.getFullYear() === currentYear
    );
  });

  // Calculate personal spending:
  // Personal expense = full amount
  // Group expense = user's individual share
  const personalSpent = currentMonthExpenses.reduce(
    (total, expense) => {
      if (expense.group) {
        return total + Number(expense.user_share || 0);
      }

      return total + Number(expense.amount || 0);
    },
    0
  );

  // Calculate the remaining personal budget
  const budgetValue = Math.max(
    0,
    Number(personalBudget) || 0
  );

  const remainingPersonalBudget = budgetValue - personalSpent;

  const budgetPercentage =
    budgetValue > 0
      ? Math.min((personalSpent / budgetValue) * 100, 100)
      : 0;

  // Save personal budget
  const savePersonalBudget = (event) => {
    event.preventDefault();

    const amount = Number(budgetInput);

    if (
      budgetInput.trim() === "" ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      setBudgetMessage("Please enter a valid budget amount.");
      return;
    }

    localStorage.setItem(BUDGET_KEY, String(amount));
    setPersonalBudget(String(amount));
    setBudgetMessage("Personal budget saved successfully.");
  };

  // Delete an expense
  const deleteExpense = async (expense) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${expense.title}"?`
    );

    if (!confirmed) {
      return;
    }

    let currentUser;

    try {
      currentUser = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      currentUser = null;
    }

    if (!currentUser?.id) {
      setError("Please log in to delete expenses.");
      return;
    }

    setDeletingId(expense.id);
    setError("");

    try {
      await api.delete(`expenses/${expense.id}/`, {
        params: {
          user_id: String(currentUser.id),
        },
      });

      setExpenses((previousExpenses) =>
        previousExpenses.filter(
          (item) => item.id !== expense.id
        )
      );
    } catch (err) {
      console.error(
        "Unable to delete expense:",
        err.response?.status,
        err.response?.data || err
      );

      if (err.response?.status === 404) {
        setError(
          "Expense not found. It may already have been deleted."
        );
      } else if (err.response?.status === 403) {
        setError(
          "You do not have permission to delete this expense."
        );
      } else if (err.response?.status === 401) {
        setError(
          "Your session may have expired. Please log in again."
        );
      } else {
        setError(
          `Could not delete the expense${
            err.response?.status
              ? ` (error ${err.response.status})`
              : ""
          }. Please check the Django server.`
        );
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="expenses-page">
      {/* Page Header */}
      <div className="expenses-header">
        <div>
          <h1>My Expenses</h1>
          <p>View and manage your expenses.</p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/addexpenses")}
        >
          + Add Expense
        </button>
      </div>

      {/* Personal Monthly Budget */}
      <section className="personal-budget-section">
        <h2>Personal Monthly Budget</h2>

        <p>
          Your personal spending includes individual expenses and
          your share of group expenses.
        </p>

        <form onSubmit={savePersonalBudget}>
          <label htmlFor="personal-budget">
            Set your monthly budget (₹)
          </label>

          <div>
            <input
              id="personal-budget"
              type="number"
              min="0"
              step="0.01"
              value={budgetInput}
              onChange={(event) => {
                setBudgetInput(event.target.value);
                setBudgetMessage("");
              }}
              placeholder="Enter monthly budget"
              required
            />

            <button type="submit">
              Save Budget
            </button>
          </div>
        </form>

        {budgetMessage && <p>{budgetMessage}</p>}

        <div className="expenses-summary">
          <div className="expense-summary-card">
            <h3>Monthly Budget</h3>
            <h2>₹{formatAmount(budgetValue)}</h2>
          </div>

          <div className="expense-summary-card">
            <h3>Total Personal Spending</h3>
            <h2>₹{formatAmount(personalSpent)}</h2>
          </div>

          <div className="expense-summary-card">
            <h3>
              {remainingPersonalBudget < 0
                ? "Budget Exceeded"
                : "Remaining Budget"}
            </h3>

            <h2>
              ₹{formatAmount(
                Math.abs(remainingPersonalBudget)
              )}

              {remainingPersonalBudget < 0
                ? " over budget"
                : ""}
            </h2>
          </div>
        </div>

        {/* Budget Progress Bar */}
        {budgetValue > 0 && (
          <div>
            <div
              style={{
                width: "100%",
                height: "12px",
                backgroundColor: "#e5e7eb",
                borderRadius: "6px",
                overflow: "hidden",
                marginTop: "12px",
              }}
            >
              <div
                style={{
                  width: `${budgetPercentage}%`,
                  height: "100%",
                  backgroundColor:
                    personalSpent > budgetValue
                      ? "#dc2626"
                      : "#16a34a",
                  transition: "width 0.3s ease",
                }}
              />
            </div>

            <p>
              {personalSpent > budgetValue
                ? "You have exceeded your monthly personal budget."
                : `${budgetPercentage.toFixed(1)}% of your budget used.`}
            </p>
          </div>
        )}
      </section>

      {/* Overall Expense Summary */}
      <div className="expenses-summary">
        <div className="expense-summary-card">
          <h3>Total Expenses</h3>
          <h2>₹{formatAmount(totalAmount)}</h2>
        </div>

        <div className="expense-summary-card">
          <h3>Number of Expenses</h3>
          <h2>{expenses.length}</h2>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="expenses-message">
          <p>{error}</p>

          <button
            type="button"
            onClick={loadExpenses}
            disabled={loading || deletingId !== null}
          >
            Refresh Expenses
          </button>
        </div>
      )}

      {/* Expenses List */}
      {loading ? (
        <p>Loading your expenses...</p>
      ) : expenses.length === 0 ? (
        <div className="expenses-empty">
          <h3>No expenses found</h3>
          <p>You have not added any expenses yet.</p>

          <button
            type="button"
            onClick={() => navigate("/addexpenses")}
          >
            Add Your First Expense
          </button>
        </div>
      ) : (
        <div className="expenses-table-container">
          <table className="expenses-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Date</th>
                <th>Paid By</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>
                    <strong>{expense.title}</strong>

                    {expense.description && (
                      <div>{expense.description}</div>
                    )}
                  </td>

                  <td>
                    {expense.category || "Uncategorized"}
                  </td>

                  <td>{expense.date || "—"}</td>

                  <td>{expense.paid_by || "—"}</td>

                  <td>
                    {expense.group ? "Group" : "Personal"}
                  </td>

                  <td>
                    ₹{formatAmount(getDisplayedAmount(expense))}
                  </td>

                  <td>
                    <button
                      type="button"
                      onClick={() => deleteExpense(expense)}
                      disabled={deletingId !== null}
                      aria-label={`Delete ${expense.title}`}
                    >
                      {deletingId === expense.id
                        ? "Deleting..."
                        : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default Expenses;