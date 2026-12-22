
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getExpenseGroupId(expense) {
  if (expense.group && typeof expense.group === "object") {
    return expense.group.id ?? null;
  }

  return expense.group ?? expense.groupId ?? expense.group_id ?? null;
}

function getCurrentMonth() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    monthIndex: now.getMonth(),
    month: `${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}`,
  };
}

function isExpenseInCurrentMonth(expense) {
  if (!expense.date) return false;

  const date = new Date(`${String(expense.date).slice(0, 10)}T12:00:00`);
  const now = new Date();

  return (
    !Number.isNaN(date.getTime()) &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear()
  );
}

function Budget() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const [personalBudget, setPersonalBudget] = useState(0);
  const [showEditPersonalBudget, setShowEditPersonalBudget] = useState(false);
  const [newPersonalBudget, setNewPersonalBudget] = useState("");

  const [editingGroupId, setEditingGroupId] = useState(null);
  const [newGroupBudget, setNewGroupBudget] = useState("");
  const [savingGroupBudget, setSavingGroupBudget] = useState(false);

  const [error, setError] = useState("");

  const userId =
    currentUser?.id != null ? String(currentUser.id) : "";

  const personalBudgetKey = userId
    ? `trackly-personal-budget-${userId}`
    : "";

  const loadData = useCallback(async (userOverride = null) => {
    setLoading(true);
    setError("");

    try {
      let user = userOverride;

      if (!user) {
        try {
          user = JSON.parse(
            localStorage.getItem("trackly-current-user") || "null"
          );
        } catch {
          user = null;
        }
      }

      setCurrentUser(user);

      if (user?.id == null || String(user.id).trim() === "") {
        setGroups([]);
        setExpenses([]);
        setPersonalBudget(0);
        setError("Please log in to view your budget.");
        return;
      }

      const userKey = `trackly-personal-budget-${user.id}`;
      const userSavedBudget = localStorage.getItem(userKey);
      const oldSavedBudget = localStorage.getItem(
        "trackly-personal-budget"
      );

      // Keep existing saved budgets, preferring the logged-in user's budget.
      const savedBudget =
        userSavedBudget !== null
          ? userSavedBudget
          : oldSavedBudget !== null
            ? oldSavedBudget
            : "0";

      setPersonalBudget(Number(savedBudget) || 0);

      const config = {
        params: { user_id: String(user.id) },
      };

      const [groupsResult, expensesResult] = await Promise.allSettled([
        api.get("groups/", config),
        api.get("expenses/", config),
      ]);

      if (groupsResult.status === "fulfilled") {
        const groupsData = getList(groupsResult.value.data).map((group) => ({
          ...group,
          budget: Number(group.budget) || 0,
          members: Array.isArray(group.members) ? group.members : [],
        }));

        setGroups(groupsData);
      } else {
        setGroups([]);
        console.error(
          "Groups API error:",
          groupsResult.reason?.response?.data ||
            groupsResult.reason?.message
        );
      }

      if (expensesResult.status === "fulfilled") {
        const expensesData = getList(expensesResult.value.data).map(
          (expense) => ({
            ...expense,
            groupId: getExpenseGroupId(expense),
            ownerId:
              expense.user_id ??
              expense.userId ??
              (typeof expense.user === "object"
                ? expense.user?.id
                : expense.user) ??
              "",
          })
        );

        setExpenses(expensesData);
      } else {
        setExpenses([]);
        console.error(
          "Expenses API error:",
          expensesResult.reason?.response?.data ||
            expensesResult.reason?.message
        );
      }

      if (
        groupsResult.status === "rejected" ||
        expensesResult.status === "rejected"
      ) {
        setError(
          "Some budget information could not be loaded. Check the Django server."
        );
      }
    } catch (err) {
      console.error("Budget loading error:", err);
      setError("An error occurred while loading your budget.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let user = null;

    try {
      user = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      console.error("Unable to read the logged-in user.");
    }

    setCurrentUser(user);
    loadData(user);
  }, [loadData]);

  // Personal expenses count in full.
  // Group expenses count only the logged-in user's share.
  const personalSpent = expenses.reduce((total, expense) => {
    if (!isExpenseInCurrentMonth(expense)) return total;

    if (expense.groupId == null) {
      if (
        userId !== "" &&
        String(expense.ownerId) === userId
      ) {
        return total + (Number(expense.amount) || 0);
      }

      return total;
    }

    return total + (Number(expense.user_share) || 0);
  }, 0);

  // Personal budget alert: only the logged-in account receives this alert.
  useEffect(() => {
    if (
      !currentUser?.id ||
      loading ||
      personalBudget <= 0 ||
      personalSpent <= personalBudget
    ) {
      return;
    }

    const { month } = getCurrentMonth();

    api
      .post("notifications/check-budget/", {
        budget_type: "personal",
        budget: personalBudget,
        spent: personalSpent,
        month,
      })
      .catch((err) => {
        console.error(
          "Could not create personal budget notification:",
          err.response?.data || err.message
        );
      });
  }, [
    currentUser?.id,
    loading,
    personalBudget,
    personalSpent,
  ]);

  // Calculate full group spending for the current month.
  const getGroupSpent = (groupId) =>
    expenses
      .filter(
        (expense) =>
          expense.groupId != null &&
          String(expense.groupId) === String(groupId) &&
          isExpenseInCurrentMonth(expense)
      )
      .reduce(
        (total, expense) => total + (Number(expense.amount) || 0),
        0
      );

  // Group budget alert: backend creates a notification for each eligible
  // registered account belonging to the group.
  useEffect(() => {
    if (!currentUser?.id || loading || groups.length === 0) {
      return;
    }

    const { month } = getCurrentMonth();

    const requests = groups
      .filter((group) => {
        const budget = Number(group.budget) || 0;
        return budget > 0 && getGroupSpent(group.id) > budget;
      })
      .map((group) => {
        const budget = Number(group.budget) || 0;
        const spent = getGroupSpent(group.id);

        return api.post("notifications/check-budget/", {
          budget_type: "group",
          group_id: group.id,
          budget,
          spent,
          month,
        });
      });

    if (requests.length > 0) {
      Promise.allSettled(requests).then((results) => {
        results.forEach((result) => {
          if (result.status === "rejected") {
            console.error(
              "Could not create group budget notification:",
              result.reason?.response?.data ||
                result.reason?.message
            );
          }
        });
      });
    }
  }, [currentUser?.id, loading, groups, expenses]);

  const formatMoney = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const getPercentage = (spent, budget) =>
    budget > 0 ? Math.round((spent / budget) * 100) : 0;

  const renderProgressBar = (spent, budget) => {
    const percentage = getPercentage(spent, budget);

    return (
      <div className="budget-progress-bar">
        <div
          className={`budget-progress-fill ${
            budget > 0 && spent > budget ? "budget-exceeded" : ""
          }`}
          style={{
            width: `${Math.min(Math.max(percentage, 0), 100)}%`,
          }}
        />
      </div>
    );
  };

  // Save the personal budget for the logged-in user.
  const handleUpdatePersonalBudget = () => {
    if (!userId || !personalBudgetKey) {
      alert("Please log in to manage your personal budget.");
      return;
    }

    const value = Number(newPersonalBudget);

    if (
      newPersonalBudget.trim() === "" ||
      !Number.isFinite(value) ||
      value <= 0
    ) {
      alert("Please enter a valid budget greater than zero.");
      return;
    }

    localStorage.setItem(personalBudgetKey, String(value));
    setPersonalBudget(value);
    setNewPersonalBudget("");
    setShowEditPersonalBudget(false);

    alert("Personal budget updated successfully!");
  };

  // Update an individual group budget through the Django API.
  const handleUpdateGroupBudget = async (group) => {
    if (!group || !userId) {
      alert("Please log in and select a group.");
      return;
    }

    const value = Number(newGroupBudget);

    if (
      newGroupBudget.trim() === "" ||
      !Number.isFinite(value) ||
      value <= 0
    ) {
      alert("Please enter a valid budget greater than zero.");
      return;
    }

    setSavingGroupBudget(true);

    try {
      await api.patch(
        `groups/${group.id}/budget/`,
        { budget: value },
        { params: { user_id: userId } }
      );

      setEditingGroupId(null);
      setNewGroupBudget("");

      await loadData(currentUser);
      alert("Group budget updated successfully!");
    } catch (err) {
      console.error(
        "Unable to update group budget:",
        err.response?.data || err.message
      );

      alert(
        err.response?.data?.error ||
          "Could not update the group budget. Check the Django server."
      );
    } finally {
      setSavingGroupBudget(false);
    }
  };

  if (loading) {
    return (
      <div className="budget-page">
        <h2>Loading budget details...</h2>
      </div>
    );
  }

  return (
    <div className="budget-page">
      <div className="page-header">
        <div>
          <h1>Budget</h1>
          <p>Manage your personal and group budgets.</p>
        </div>
      </div>

      {error && (
        <div className="budget-error">
          <p>{error}</p>
          <button type="button" onClick={() => loadData(currentUser)}>
            Refresh
          </button>
        </div>
      )}

      {/* PERSONAL BUDGET */}
      <section className="dashboard-card budget-detail-card">
        <div className="card-header">
          <div>
            <h3>Personal Budget</h3>
            <p>
              Includes personal expenses and your share of group expenses
              for the current month.
            </p>
          </div>

          <button
            type="button"
            className="edit-budget-btn"
            onClick={() => {
              setNewPersonalBudget(String(personalBudget || ""));
              setShowEditPersonalBudget(true);
            }}
          >
            <i className="bi bi-pencil"></i> Edit Budget
          </button>
        </div>

        {showEditPersonalBudget && (
          <div className="edit-budget-form">
            <label htmlFor="personal-budget">
              Monthly Personal Budget (₹)
            </label>

            <input
              id="personal-budget"
              type="number"
              min="1"
              step="0.01"
              value={newPersonalBudget}
              onChange={(event) =>
                setNewPersonalBudget(event.target.value)
              }
              placeholder="Enter your monthly budget"
            />

            <div className="budget-form-buttons">
              <button
                type="button"
                onClick={handleUpdatePersonalBudget}
              >
                Save
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowEditPersonalBudget(false);
                  setNewPersonalBudget("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="budget-detail-grid">
          <div>
            <span>Monthly Budget</span>
            <strong>{formatMoney(personalBudget)}</strong>
          </div>

          <div>
            <span>Total Spent</span>
            <strong>{formatMoney(personalSpent)}</strong>
          </div>

          <div>
            <span>
              {personalBudget - personalSpent < 0
                ? "Budget Exceeded"
                : "Remaining"}
            </span>
            <strong>
              {formatMoney(Math.abs(personalBudget - personalSpent))}
            </strong>
          </div>
        </div>

        <div className="budget-progress-section">
          {renderProgressBar(personalSpent, personalBudget)}

          <p>
            {personalBudget <= 0
              ? "Set a personal budget to track your spending."
              : personalSpent > personalBudget
                ? `Budget exceeded by ${formatMoney(
                    personalSpent - personalBudget
                  )}`
                : `${getPercentage(
                    personalSpent,
                    personalBudget
                  )}% of your budget used`}
          </p>
        </div>
      </section>

      {/* GROUP BUDGETS */}
      <section className="dashboard-card">
        <div className="card-header">
          <div>
            <h3>Group Budgets</h3>
            <p>View and manage each group's budget separately.</p>
          </div>
        </div>

        {groups.length > 0 ? (
          <div className="group-budget-list">
            {groups.map((group) => {
              const budget = Number(group.budget) || 0;
              const spent = getGroupSpent(group.id);
              const remaining = budget - spent;
              const percentage = getPercentage(spent, budget);
              const isEditing = editingGroupId === group.id;

              return (
                <div className="group-budget-item" key={group.id}>
                  <div className="group-budget-header">
                    <div>
                      <strong>{group.name}</strong>
                      <small>{group.members.length} members</small>
                    </div>

                    <button
                      type="button"
                      className="edit-budget-btn"
                      onClick={() => {
                        setEditingGroupId(group.id);
                        setNewGroupBudget(String(budget || ""));
                      }}
                    >
                      <i className="bi bi-pencil"></i> Edit Budget
                    </button>
                  </div>

                  {isEditing && (
                    <div className="edit-budget-form">
                      <label htmlFor={`group-budget-${group.id}`}>
                        Group Budget (₹)
                      </label>

                      <input
                        id={`group-budget-${group.id}`}
                        type="number"
                        min="1"
                        step="0.01"
                        value={newGroupBudget}
                        onChange={(event) =>
                          setNewGroupBudget(event.target.value)
                        }
                        placeholder="Enter group budget"
                      />

                      <div className="budget-form-buttons">
                        <button
                          type="button"
                          onClick={() => handleUpdateGroupBudget(group)}
                          disabled={savingGroupBudget}
                        >
                          {savingGroupBudget ? "Saving..." : "Save"}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingGroupId(null);
                            setNewGroupBudget("");
                          }}
                          disabled={savingGroupBudget}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="budget-detail-grid">
                    <div>
                      <span>Group Budget</span>
                      <strong>{formatMoney(budget)}</strong>
                    </div>

                    <div>
                      <span>Total Group Spent</span>
                      <strong>{formatMoney(spent)}</strong>
                    </div>

                    <div>
                      <span>
                        {remaining < 0 ? "Budget Exceeded" : "Remaining"}
                      </span>
                      <strong>{formatMoney(Math.abs(remaining))}</strong>
                    </div>
                  </div>

                  <div className="budget-progress-section">
                    {renderProgressBar(spent, budget)}

                    <div className="group-budget-footer">
                      <span>
                        {budget > 0
                          ? `${percentage}% used`
                          : "No budget set"}
                      </span>

                      <span>
                        {remaining >= 0
                          ? `${formatMoney(remaining)} remaining`
                          : `${formatMoney(Math.abs(remaining))} over budget`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-budget">
            <i className="bi bi-wallet2"></i>
            <h3>No groups available</h3>
            <p>Create or join a group to manage group budgets.</p>

            <button
              type="button"
              onClick={() => navigate("/groups")}
            >
              Go to Groups
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default Budget;
