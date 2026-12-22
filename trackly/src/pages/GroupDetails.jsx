
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../api";

function normalizeMembers(members) {
  if (!Array.isArray(members)) return [];

  return members.map((member) => ({
    ...member,
    name:
      typeof member === "string"
        ? member
        : member?.name || "Unknown Member",
    role:
      typeof member === "string"
        ? "Member"
        : member?.role || "Member",
    userId:
      typeof member === "string"
        ? ""
        : member?.user_id || member?.userId || "",
  }));
}

function getList(data) {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}

function GroupDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const [removingMemberId, setRemovingMemberId] = useState(null);
  const [showEditBudget, setShowEditBudget] = useState(false);
  const [newBudget, setNewBudget] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  const currentUserId = currentUser?.id
    ? String(currentUser.id)
    : "";

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const storedUser = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );

      setCurrentUser(storedUser);

      if (!storedUser?.id) {
        setGroup(null);
        setExpenses([]);
        return;
      }

      const userId = String(storedUser.id);

      const [groupsResponse, expensesResponse] = await Promise.all([
        api.get("groups/", {
          params: { user_id: userId },
        }),
        api.get("expenses/", {
          params: { user_id: userId },
        }),
      ]);

      const groupsData = getList(groupsResponse.data);
      const expensesData = getList(expensesResponse.data);

      const selectedGroup = groupsData.find(
        (item) => String(item.id) === String(id)
      );

      if (!selectedGroup) {
        setGroup(null);
        setExpenses([]);
        return;
      }

      const groupMembers = normalizeMembers(selectedGroup.members);

      setGroup({
        ...selectedGroup,
        members: groupMembers,
        budget: Number(selectedGroup.budget) || 0,
      });

      const groupExpenses = expensesData.filter((expense) => {
        const expenseGroupId =
          typeof expense.group === "object"
            ? expense.group?.id
            : expense.group;

        return String(expenseGroupId) === String(id);
      });

      setExpenses(groupExpenses);
    } catch (error) {
      console.error("Error loading group details:", error);
      console.error("API response:", error.response?.data);
      setGroup(null);
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const money = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;

  const currentUserName =
    currentUser?.name?.trim().toLowerCase() || "";

  const isAdmin = Boolean(
    group &&
      currentUser &&
      group.members.some((member) => {
        if (member.role?.toLowerCase() !== "admin") return false;

        if (currentUserId && member.userId) {
          return String(member.userId) === currentUserId;
        }

        return (
          member.name?.trim().toLowerCase() === currentUserName
        );
      })
  );

  // Group budgets use the FULL amount of every group expense.
  // The backend's GroupSerializer.spent also sums full expense amounts.
  const calculatedExpenseTotal = expenses.reduce(
    (total, expense) => total + (Number(expense.amount) || 0),
    0
  );

  const budget = Number(group?.budget) || 0;

  const groupExpenseTotal =
    group?.spent !== undefined && group?.spent !== null
      ? Number(group.spent) || 0
      : calculatedExpenseTotal;

  const remainingBudget = budget - groupExpenseTotal;

  const budgetPercentage =
    budget > 0
      ? Math.round((groupExpenseTotal / budget) * 100)
      : 0;

  const recentExpenses = [...expenses]
    .sort((a, b) => {
      const dateA = new Date(a.date || a.created_at || 0).getTime() || 0;
      const dateB = new Date(b.date || b.created_at || 0).getTime() || 0;
      return dateB - dateA;
    })
    .slice(0, 5);

  const requestParams = {
    params: { user_id: currentUserId },
  };

  const handleRemoveMember = async (member) => {
    if (!isAdmin) {
      alert("Only the group admin can remove members.");
      return;
    }

    if (member.role?.toLowerCase() === "admin") {
      alert("The group admin cannot be removed.");
      return;
    }

    if (!member.id) {
      alert("This member has no database ID. Refresh and try again.");
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to remove ${member.name} from this group?`
      )
    ) {
      return;
    }

    setRemovingMemberId(member.id);

    try {
      await api.delete(
        `groups/${id}/remove-member/${member.id}/`,
        requestParams
      );

      await loadData();
      alert("Member removed successfully!");
    } catch (error) {
      console.error("Error removing member:", error);
      alert(
        error.response?.data?.error ||
          "Could not remove the member. Please try again."
      );
    } finally {
      setRemovingMemberId(null);
    }
  };

  const handleUpdateBudget = async () => {
    if (!isAdmin) {
      alert("Only the group admin can edit the budget.");
      return;
    }

    if (newBudget.trim() === "") {
      alert("Please enter a budget.");
      return;
    }

    const amount = Number(newBudget);

    if (!Number.isFinite(amount) || amount < 0) {
      alert("Please enter a valid budget.");
      return;
    }

    setSavingBudget(true);

    try {
      await api.patch(
        `groups/${id}/budget/`,
        { budget: amount },
        requestParams
      );

      setShowEditBudget(false);
      setNewBudget("");

      await loadData();
      alert("Group budget updated successfully!");
    } catch (error) {
      console.error("Error updating budget:", error);
      alert(
        error.response?.data?.error ||
          "Could not update the budget. Please try again."
      );
    } finally {
      setSavingBudget(false);
    }
  };

  if (loading) {
    return (
      <div className="group-not-found">
        <h2>Loading group details...</h2>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="group-not-found">
        <i className="bi bi-people"></i>
        <h2>Group not found</h2>
        <p>
          Unable to load this group. Check that you are logged in
          with an account that belongs to this group.
        </p>
        <button onClick={() => navigate("/groups")}>
          Back to Groups
        </button>
        <button onClick={loadData}>Try Again</button>
      </div>
    );
  }

  return (
    <div className="group-details-page">
      <button
        className="back-button"
        onClick={() => navigate("/groups")}
      >
        <i className="bi bi-arrow-left"></i> Back to Groups
      </button>

      <div className="group-details-header">
        <div className="group-title-section">
          <div className="large-group-icon">
            <i className="bi bi-people-fill"></i>
          </div>

          <div>
            <h1>{group.name}</h1>
            <p>{group.description || "Manage your group expenses."}</p>

            <div className="group-code-small">
              <span>Group Code:</span>
              <strong>{group.code || "Not available"}</strong>
            </div>
          </div>
        </div>

        <button
          className="add-expense-btn"
          onClick={() => navigate("/addexpenses")}
        >
          <i className="bi bi-plus-lg"></i> Add Expense
        </button>
      </div>

      {!isAdmin && (
        <p>
          <i className="bi bi-info-circle"></i>{" "}
          Only the group admin can remove members or edit the budget.
          Members can join through an invitation or group code.
        </p>
      )}

      <div className="group-summary-grid">
        <div className="group-summary-card">
          <div className="group-summary-icon">
            <i className="bi bi-cash-stack"></i>
          </div>
          <div>
            <span>Total Expenses</span>
            <h2>{money(groupExpenseTotal)}</h2>
          </div>
        </div>

        <div className="group-summary-card">
          <div className="group-summary-icon">
            <i className="bi bi-people"></i>
          </div>
          <div>
            <span>Members</span>
            <h2>{group.members.length}/10</h2>
          </div>
        </div>

        <div className="group-summary-card">
          <div className="group-summary-icon">
            <i className="bi bi-wallet2"></i>
          </div>
          <div>
            <span>Budget</span>
            <h2>{money(budget)}</h2>
          </div>
        </div>

        <div className="group-summary-card">
          <div className="group-summary-icon">
            <i className="bi bi-pie-chart"></i>
          </div>
          <div>
            <span>
              {remainingBudget < 0 ? "Over Budget" : "Remaining"}
            </span>
            <h2>{money(Math.abs(remainingBudget))}</h2>
          </div>
        </div>
      </div>

      <div className="group-details-grid">
        <div className="dashboard-card">
          <div className="card-header">
            <div>
              <h3>Group Members</h3>
              <p>{group.members.length} people in this group</p>
            </div>
          </div>

          <div className="group-members-list">
            {group.members.length > 0 ? (
              group.members.map((member, index) => (
                <div
                  className="group-member-row"
                  key={member.id || `${member.name}-${index}`}
                >
                  <div className="member-avatar large">
                    {member.name.charAt(0).toUpperCase()}
                  </div>

                  <div className="member-details">
                    <strong>{member.name}</strong>
                    <small>{member.role}</small>
                  </div>

                  {member.role?.toLowerCase() === "admin" ? (
                    <span className="admin-badge">
                      <i className="bi bi-star-fill"></i> Admin
                    </span>
                  ) : (
                    isAdmin && (
                      <button
                        className="remove-member-btn"
                        onClick={() => handleRemoveMember(member)}
                        disabled={removingMemberId === member.id}
                      >
                        <i className="bi bi-person-dash"></i>{" "}
                        {removingMemberId === member.id
                          ? "Removing..."
                          : "Remove"}
                      </button>
                    )
                  )}
                </div>
              ))
            ) : (
              <p>No members found for this group.</p>
            )}
          </div>

          {group.members.length >= 10 && (
            <p>Maximum group size reached: 10 members.</p>
          )}
        </div>

        <div className="dashboard-card">
          <div className="card-header">
            <div>
              <h3>Group Budget</h3>
              <p>Spending progress</p>
            </div>

            {isAdmin && (
              <button
                className="edit-budget-btn"
                onClick={() => {
                  setNewBudget(String(budget));
                  setShowEditBudget(true);
                }}
              >
                <i className="bi bi-pencil"></i> Edit
              </button>
            )}
          </div>

          {showEditBudget && isAdmin && (
            <div className="edit-budget-form">
              <label htmlFor="group-budget">Group Budget (₹)</label>

              <input
                id="group-budget"
                type="number"
                min="0"
                step="0.01"
                value={newBudget}
                onChange={(event) => setNewBudget(event.target.value)}
                placeholder="Enter budget amount"
              />

              <div className="budget-form-buttons">
                <button
                  onClick={handleUpdateBudget}
                  disabled={savingBudget}
                >
                  {savingBudget ? "Saving..." : "Save"}
                </button>

                <button
                  onClick={() => {
                    setShowEditBudget(false);
                    setNewBudget("");
                  }}
                  disabled={savingBudget}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="group-budget-large">
            <div className="budget-large-header">
              <strong>{money(groupExpenseTotal)}</strong>
              <span>of {money(budget)}</span>
            </div>

            <div className="budget-progress">
              <div
                className="progress-bar"
                style={{
                  width: `${Math.min(
                    Math.max(budgetPercentage, 0),
                    100
                  )}%`,
                  backgroundColor:
                    groupExpenseTotal > budget && budget > 0
                      ? "#dc3545"
                      : undefined,
                }}
              ></div>
            </div>

            <div className="budget-large-footer">
              <span>{budgetPercentage}% used</span>
              <strong>
                {remainingBudget < 0
                  ? `${money(Math.abs(remainingBudget))} over budget`
                  : `${money(remainingBudget)} remaining`}
              </strong>
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-card group-expenses-card">
        <div className="card-header">
          <div>
            <h3>Recent Group Expenses</h3>
            <p>Latest expenses in {group.name}</p>
          </div>

          <button
            className="view-all-btn"
            onClick={() => navigate("/expenses")}
          >
            View All
          </button>
        </div>

        {recentExpenses.length > 0 ? (
          recentExpenses.map((expense) => (
            <div className="transaction" key={expense.id}>
              <div className="transaction-left">
                <div className="transaction-icon">
                  {expense.icon || "💰"}
                </div>

                <div>
                  <strong>{expense.title}</strong>
                  <small>{expense.category || "Other"}</small>

                  {expense.paid_by && (
                    <small>Paid by: {expense.paid_by}</small>
                  )}

                  {expense.date && <small>{expense.date}</small>}
                </div>
              </div>

              <strong className="expense-amount">
                -{money(expense.amount)}
              </strong>
            </div>
          ))
        ) : (
          <div className="empty-group-expenses">
            <i className="bi bi-receipt"></i>
            <p>No expenses added to this group yet.</p>
            <button onClick={() => navigate("/addexpenses")}>
              Add First Expense
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default GroupDetails;
