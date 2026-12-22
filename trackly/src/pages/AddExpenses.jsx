
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function AddExpenses() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      return null;
    }
  });

  const [formData, setFormData] = useState({
    expenseType: "Personal",
    title: "",
    amount: "",
    category: "",
    date: "",
    payment: "",
    paidBy: "",
    splitBetween: [],
    description: "",
    groupId: "",
  });

  const userId = currentUser?.id
    ? String(currentUser.id)
    : "";

  // Keep the current user synchronized.
  useEffect(() => {
    const syncUser = () => {
      try {
        setCurrentUser(
          JSON.parse(
            localStorage.getItem("trackly-current-user") || "null"
          )
        );
      } catch {
        setCurrentUser(null);
      }
    };

    window.addEventListener("trackly-user-changed", syncUser);

    return () => {
      window.removeEventListener("trackly-user-changed", syncUser);
    };
  }, []);

  // Load groups belonging to the logged-in user.
  useEffect(() => {
    let cancelled = false;

    const fetchGroups = async () => {
      setGroupsLoading(true);

      try {
        if (!userId) {
          if (!cancelled) setGroups([]);
          return;
        }

        const response = await api.get("groups/", {
          params: { user_id: userId },
        });

        const data = Array.isArray(response.data)
          ? response.data
          : response.data?.results || [];

        if (!cancelled) {
          setGroups(data);
        }
      } catch (error) {
        console.error(
          "Unable to load groups:",
          error.response?.data || error.message
        );

        if (!cancelled) {
          setGroups([]);
        }
      } finally {
        if (!cancelled) {
          setGroupsLoading(false);
        }
      }
    };

    fetchGroups();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleExpenseTypeChange = (event) => {
    const expenseType = event.target.value;

    setFormData((previous) => ({
      ...previous,
      expenseType,
      groupId: "",
      paidBy: "",
      splitBetween: [],
    }));
  };

  const handleGroupChange = (event) => {
    setFormData((previous) => ({
      ...previous,
      groupId: event.target.value,
      paidBy: "",
      splitBetween: [],
    }));
  };

  const selectedGroup = groups.find(
    (group) => String(group.id) === String(formData.groupId)
  );

  const members = Array.isArray(selectedGroup?.members)
    ? selectedGroup.members
        .filter(
          (member) =>
            member &&
            member.id !== undefined &&
            member.id !== null
        )
        .map((member) => ({
          id: String(member.id),
          name:
            member.name ||
            member.user_name ||
            member.username ||
            member.user?.name ||
            member.user?.username ||
            `Member ${member.id}`,
        }))
    : [];

  const handleMemberChange = (memberId) => {
    setFormData((previous) => {
      const alreadySelected =
        previous.splitBetween.includes(memberId);

      return {
        ...previous,
        splitBetween: alreadySelected
          ? previous.splitBetween.filter(
              (id) => id !== memberId
            )
          : [...previous.splitBetween, memberId],
      };
    });
  };

  const calculateSplit = () => {
    const amount = Number(formData.amount);
    const count = formData.splitBetween.length;

    if (!Number.isFinite(amount) || amount <= 0 || count === 0) {
      return "0.00";
    }

    return (amount / count).toFixed(2);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!userId) {
      alert("Please log in before adding an expense.");
      navigate("/dashboard");
      return;
    }

    if (!formData.title.trim()) {
      alert("Please enter an expense title.");
      return;
    }

    if (
      !formData.amount ||
      !Number.isFinite(Number(formData.amount)) ||
      Number(formData.amount) <= 0
    ) {
      alert("Please enter a valid amount.");
      return;
    }

    if (!formData.category) {
      alert("Please select a category.");
      return;
    }

    if (!formData.date) {
      alert("Please select a date.");
      return;
    }

    if (!formData.payment) {
      alert("Please select a payment method.");
      return;
    }

    if (
      formData.expenseType === "Group" &&
      !formData.groupId
    ) {
      alert("Please select a group.");
      return;
    }

    if (
      formData.expenseType === "Group" &&
      !formData.paidBy
    ) {
      alert("Please select who paid for this expense.");
      return;
    }

    if (saving) return;

    setSaving(true);

    try {
      const payload = {
        user_id: userId,
        title: formData.title.trim(),
        paid_by:
          formData.expenseType === "Group"
            ? formData.paidBy
            : currentUser?.name || "",
        amount: Number(formData.amount),
        category: formData.category,
        date: formData.date,
        description: formData.description,
        group:
          formData.expenseType === "Group"
            ? Number(formData.groupId)
            : null,
        split_between:
          formData.expenseType === "Group"
            ? formData.splitBetween.map(Number)
            : [],
      };

      // Save expense in the database.
      await api.post("expenses/", payload);

      // Notify other pages to refresh their data.
      window.dispatchEvent(
        new Event("trackly-data-updated")
      );

      // Ask the application to check the budget immediately.
      window.dispatchEvent(
        new Event("trackly-budget-check")
      );

      alert("Expense saved successfully!");

      navigate("/expenses");
    } catch (error) {
      console.error(
        "Unable to save expense:",
        error.response?.data || error.message
      );

      const details = error.response?.data;

      const message =
        details && typeof details === "object"
          ? Object.entries(details)
              .map(([field, messages]) => {
                const value = Array.isArray(messages)
                  ? messages.join(", ")
                  : typeof messages === "object"
                    ? JSON.stringify(messages)
                    : String(messages);

                return `${field}: ${value}`;
              })
              .join("\n")
          : error.message || "Please check the Django server.";

      alert(`Could not save the expense.\n${message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="add-expense-page">
      <div className="add-expense-header">
        <div>
          <h1>Add Expense</h1>
          <p>Record a personal or group expense.</p>
        </div>

        <button
          type="button"
          className="back-btn"
          onClick={() => navigate("/expenses")}
        >
          <i className="bi bi-arrow-left"></i>
          Back to Expenses
        </button>
      </div>

      <div className="add-expense-card">
        <form onSubmit={handleSubmit}>
          {/* Expense Type */}
          <div className="form-section">
            <div className="section-title">
              <div className="section-icon">
                <i className="bi bi-wallet2"></i>
              </div>

              <div>
                <h3>Expense Type</h3>
                <p>
                  Choose whether this expense is personal or shared.
                </p>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="expenseType">Expense Type</label>

              <select
                id="expenseType"
                name="expenseType"
                value={formData.expenseType}
                onChange={handleExpenseTypeChange}
                required
              >
                <option value="Personal">Personal Expense</option>
                <option value="Group">Group Expense</option>
              </select>
            </div>

            {formData.expenseType === "Personal" && (
              <p>
                <i className="bi bi-lock"></i>{" "}
                This expense is marked as personal and assigned to your
                account.
              </p>
            )}

            {formData.expenseType === "Group" && (
              <div className="form-group">
                <label htmlFor="groupId">Select Group</label>

                <select
                  id="groupId"
                  name="groupId"
                  value={formData.groupId}
                  onChange={handleGroupChange}
                  required
                  disabled={groupsLoading}
                >
                  <option value="">
                    {groupsLoading
                      ? "Loading groups..."
                      : "Select Group"}
                  </option>

                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>

                {!groupsLoading && groups.length === 0 && (
                  <p>No groups found for this account.</p>
                )}
              </div>
            )}
          </div>

          {/* Expense Details */}
          <div className="form-section">
            <div className="section-title">
              <div className="section-icon">
                <i className="bi bi-receipt"></i>
              </div>

              <div>
                <h3>Expense Details</h3>
                <p>Enter the basic information about the expense.</p>
              </div>
            </div>

            <div className="row g-4">
              <div className="col-md-6">
                <label htmlFor="title">Expense Title</label>

                <div className="input-group-custom">
                  <i className="bi bi-pencil"></i>

                  <input
                    id="title"
                    type="text"
                    name="title"
                    placeholder="e.g. Dinner"
                    value={formData.title}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              <div className="col-md-6">
                <label htmlFor="amount">Amount (₹)</label>

                <div className="input-group-custom">
                  <i className="bi bi-currency-rupee"></i>

                  <input
                    id="amount"
                    type="number"
                    name="amount"
                    min="0.01"
                    step="0.01"
                    placeholder="Enter amount"
                    value={formData.amount}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              <div className="col-md-6">
                <label htmlFor="category">Category</label>

                <div className="input-group-custom">
                  <i className="bi bi-tags"></i>

                  <select
                    id="category"
                    name="category"
                    value={formData.category}
                    onChange={handleChange}
                    required
                  >
                    <option value="">Select Category</option>
                    <option value="Food">Food</option>
                    <option value="Shopping">Shopping</option>
                    <option value="Transport">Transport</option>
                    <option value="Bills">Bills</option>
                    <option value="Entertainment">Entertainment</option>
                    <option value="Health">Health</option>
                    <option value="Education">Education</option>
                    <option value="Travel">Travel</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="col-md-6">
                <label htmlFor="date">Date</label>

                <div className="input-group-custom">
                  <i className="bi bi-calendar3"></i>

                  <input
                    id="date"
                    type="date"
                    name="date"
                    value={formData.date}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              <div className="col-md-6">
                <label htmlFor="payment">Payment Method</label>

                <div className="input-group-custom">
                  <i className="bi bi-credit-card"></i>

                  <select
                    id="payment"
                    name="payment"
                    value={formData.payment}
                    onChange={handleChange}
                    required
                  >
                    <option value="">Select payment method</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Debit/Credit Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              {formData.expenseType === "Group" && (
                <div className="col-md-6">
                  <label htmlFor="paidBy">Paid By</label>

                  <div className="input-group-custom">
                    <i className="bi bi-person"></i>

                    <select
                      id="paidBy"
                      name="paidBy"
                      value={formData.paidBy}
                      onChange={handleChange}
                      required
                      disabled={
                        !formData.groupId || members.length === 0
                      }
                    >
                      <option value="">Select member</option>

                      {members.map((member) => (
                        <option key={member.id} value={member.name}>
                          {member.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {formData.groupId && members.length === 0 && (
                    <p>
                      No members with valid IDs were returned for this group.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Split Expense */}
          {formData.expenseType === "Group" && (
            <div className="form-section">
              <div className="section-title">
                <div className="section-icon">
                  <i className="bi bi-people"></i>
                </div>

                <div>
                  <h3>Split Expense (Optional)</h3>
                  <p>
                    Select members to share this expense, or leave this
                    section empty.
                  </p>
                </div>
              </div>

              <label>Split Between (Optional)</label>

              <div className="split-members">
                {!formData.groupId ? (
                  <p>Select a group to view its members.</p>
                ) : members.length === 0 ? (
                  <p>No members with valid IDs were returned for this group.</p>
                ) : (
                  members.map((member) => (
                    <label key={member.id} className="member-checkbox">
                      <input
                        type="checkbox"
                        checked={formData.splitBetween.includes(member.id)}
                        onChange={() => handleMemberChange(member.id)}
                      />
                      <span>{member.name}</span>
                    </label>
                  ))
                )}
              </div>

              {formData.splitBetween.length > 0 &&
                Number(formData.amount) > 0 && (
                  <div className="split-result">
                    <div>
                      <strong>Each member pays</strong>
                      <p>
                        {formData.splitBetween.length} members selected
                      </p>
                    </div>

                    <strong className="split-amount">
                      ₹{calculateSplit()}
                    </strong>
                  </div>
                )}
            </div>
          )}

          {/* Description */}
          <div className="form-section">
            <div className="section-title">
              <div className="section-icon">
                <i className="bi bi-chat-left-text"></i>
              </div>

              <div>
                <h3>Description</h3>
                <p>Add any additional information.</p>
              </div>
            </div>

            <textarea
              name="description"
              rows="4"
              placeholder="Add a short description..."
              value={formData.description}
              onChange={handleChange}
            />
          </div>

          {/* Receipt */}
          <div className="form-section receipt-section">
            <div className="section-title">
              <div className="section-icon">
                <i className="bi bi-camera"></i>
              </div>

              <div>
                <h3>Receipt</h3>
                <p>
                  Use Trackly's smart scanning feature to extract expense
                  details from a receipt.
                </p>
              </div>
            </div>

            <div className="receipt-options">
              <button
                type="button"
                className="smart-scan-card"
                onClick={() => navigate("/scan-receipt")}
              >
                <div className="smart-icon purple">
                  <i className="bi bi-file-earmark-text"></i>
                </div>

                <div>
                  <strong>Scan with OCR</strong>
                  <span>Automatically extract expense details</span>
                </div>

                <i className="bi bi-chevron-right"></i>
              </button>
            </div>
          </div>

          {/* Buttons */}
          <div className="form-actions">
            <button
              type="button"
              className="cancel-btn"
              onClick={() => navigate("/expenses")}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="save-expense-btn"
              disabled={saving}
            >
              <i className="bi bi-check-lg"></i>
              {saving ? "Saving..." : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AddExpenses;
