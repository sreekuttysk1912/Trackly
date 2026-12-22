
import React, { useEffect, useMemo, useState } from "react";
import api from "../api";

// Colours used in both pie charts
const CHART_COLORS = [
  "#6366f1",
  "#06b6d4",
  "#f59e0b",
  "#ef4444",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
  "#14b8a6",
  "#f97316",
];

function PieChart({ data, total, formatMoney }) {
  const chartData = data.filter(([, amount]) => amount > 0);

  if (!chartData.length || total <= 0) {
    return (
      <div className="empty-report">
        <p>No data available for this chart.</p>
      </div>
    );
  }

  let currentAngle = 0;

  const gradientParts = chartData.map(([name, amount], index) => {
    const percentage = (amount / total) * 100;
    const startAngle = currentAngle;
    const endAngle = currentAngle + percentage * 3.6;

    currentAngle = endAngle;

    return {
      name,
      amount,
      percentage,
      color: CHART_COLORS[index % CHART_COLORS.length],
      startAngle,
      endAngle,
    };
  });

  const gradient = gradientParts
    .map(
      (item) =>
        `${item.color} ${item.startAngle}deg ${item.endAngle}deg`
    )
    .join(", ");

  return (
    <div className="report-pie-layout">
      <div className="report-pie-chart-container">
        <div
          className="report-pie-chart"
          style={{
            background: `conic-gradient(${gradient})`,
          }}
          role="img"
          aria-label="Pie chart showing spending distribution"
        >
          <div className="report-pie-center">
            <span>Total Spending</span>
            <strong>{formatMoney(total)}</strong>
          </div>
        </div>
      </div>

      <div className="report-pie-legend">
        {gradientParts.map((item) => (
          <div className="report-pie-legend-item" key={item.name}>
            <div className="report-pie-legend-left">
              <span
                className="report-pie-color"
                style={{ backgroundColor: item.color }}
              />
              <span className="report-pie-name">{item.name}</span>
            </div>

            <div className="report-pie-legend-right">
              <strong>{formatMoney(item.amount)}</strong>
              <small>{Math.round(item.percentage)}%</small>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Reports() {
  const [expenses, setExpenses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState("All Groups");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Load expenses and groups from the backend
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        const user = JSON.parse(
          localStorage.getItem("trackly-current-user") || "null"
        );

        if (!user?.id) {
          if (!cancelled) {
            setCurrentUser(null);
            setExpenses([]);
            setGroups([]);
          }
          return;
        }

        const config = {
          params: { user_id: String(user.id) },
        };

        const [expensesResponse, groupsResponse] = await Promise.all([
          api.get("expenses/", config),
          api.get("groups/", config),
        ]);

        const expenseData = Array.isArray(expensesResponse.data)
          ? expensesResponse.data
          : expensesResponse.data?.results || [];

        const groupData = Array.isArray(groupsResponse.data)
          ? groupsResponse.data
          : groupsResponse.data?.results || [];

        const normalizedExpenses = expenseData.map((expense) => ({
          ...expense,
          groupId:
            expense.group && typeof expense.group === "object"
              ? expense.group.id ?? null
              : expense.group ??
                expense.groupId ??
                expense.group_id ??
                null,
          userId:
            expense.user_id ??
            expense.userId ??
            (typeof expense.user === "object"
              ? expense.user?.id
              : expense.user) ??
            "",
        }));

        if (!cancelled) {
          setCurrentUser(user);
          setExpenses(normalizedExpenses);
          setGroups(groupData);
        }
      } catch (error) {
        console.error("Unable to load report data:", error);

        if (!cancelled) {
          setExpenses([]);
          setGroups([]);
        }
      }
    };

    loadData();

    const refresh = () => loadData();

    window.addEventListener("focus", refresh);
    window.addEventListener("trackly-data-updated", refresh);
    window.addEventListener("trackly-user-changed", refresh);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("trackly-data-updated", refresh);
      window.removeEventListener("trackly-user-changed", refresh);
    };
  }, []);

  const currentUserId =
    currentUser?.id != null ? String(currentUser.id) : "";

  const formatMoney = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      maximumFractionDigits: 2,
    })}`;

  const getExpenseGroupId = (expense) => {
    if (expense.group && typeof expense.group === "object") {
      return expense.group.id ?? null;
    }

    return (
      expense.groupId ??
      expense.group_id ??
      expense.group ??
      null
    );
  };

  const getExpenseUserId = (expense) =>
    expense.userId ??
    expense.user_id ??
    (typeof expense.user === "object"
      ? expense.user?.id
      : expense.user) ??
    "";

  const getExpenseAmount = (expense) =>
    Number(expense.amount) || 0;

  const getGroupName = (groupId) => {
    const group = groups.find(
      (item) => String(item.id) === String(groupId)
    );

    return group?.name || "Unknown Group";
  };

  // Personal expenses belonging to the current user
  const personalExpenses = useMemo(
    () =>
      expenses.filter(
        (expense) =>
          getExpenseGroupId(expense) == null &&
          currentUserId !== "" &&
          String(getExpenseUserId(expense)) === currentUserId
      ),
    [expenses, currentUserId]
  );

  // Filter by personal expenses, all expenses, or selected group
  const groupFilteredExpenses = useMemo(() => {
    if (selectedGroup === "Personal") {
      return personalExpenses;
    }

    if (selectedGroup === "All Groups") {
      return expenses.filter(
        (expense) =>
          getExpenseGroupId(expense) != null ||
          (currentUserId !== "" &&
            String(getExpenseUserId(expense)) === currentUserId)
      );
    }

    return expenses.filter(
      (expense) =>
        String(getExpenseGroupId(expense)) === String(selectedGroup)
    );
  }, [expenses, personalExpenses, currentUserId, selectedGroup]);

  // Apply the selected date range
  const filteredExpenses = useMemo(
    () =>
      groupFilteredExpenses.filter((expense) => {
        const date = String(expense.date || "").slice(0, 10);

        if ((startDate || endDate) && !date) return false;
        if (startDate && date < startDate) return false;
        if (endDate && date > endDate) return false;

        return true;
      }),
    [groupFilteredExpenses, startDate, endDate]
  );

  // Summary calculations
  const totalExpenses = filteredExpenses.reduce(
    (total, expense) => total + getExpenseAmount(expense),
    0
  );

  const transactionCount = filteredExpenses.length;

  const averageExpense =
    transactionCount > 0
      ? totalExpenses / transactionCount
      : 0;

  const highestExpense = filteredExpenses.reduce(
    (highest, expense) =>
      Math.max(highest, getExpenseAmount(expense)),
    0
  );

  // Spending by category
  const categoryData = useMemo(() => {
    const totals = {};

    filteredExpenses.forEach((expense) => {
      const category = expense.category || "Other";

      totals[category] =
        (totals[category] || 0) + getExpenseAmount(expense);
    });

    return Object.entries(totals).sort((a, b) => b[1] - a[1]);
  }, [filteredExpenses]);

  // Spending by group
  const groupData = useMemo(() => {
    const totals = {};

    filteredExpenses.forEach((expense) => {
      const groupId = getExpenseGroupId(expense);
      const name =
        groupId == null ? "Personal" : getGroupName(groupId);

      totals[name] = (totals[name] || 0) + getExpenseAmount(expense);
    });

    return Object.entries(totals).sort((a, b) => b[1] - a[1]);
  }, [filteredExpenses, groups]);

  const clearFilters = () => {
    setSelectedGroup("All Groups");
    setStartDate("");
    setEndDate("");
  };

  return (
    <div className="reports-page">
      {/* PAGE HEADER */}
      <div className="page-header">
        <div>
          <h1>Reports</h1>
          <p>Analyze your Trackly spending</p>
        </div>
      </div>

      {/* 1. REPORT FILTERS */}
      <div className="report-filter-card">
        <div>
          <h3>Report Filters</h3>
          <p>Choose personal expenses, a group, and a date range.</p>
        </div>

        <div className="report-filter-controls">
          <div className="report-filter-field">
            <label htmlFor="report-group">
              Expense Type / Group
            </label>

            <select
              id="report-group"
              value={selectedGroup}
              onChange={(event) =>
                setSelectedGroup(event.target.value)
              }
            >
              <option value="All Groups">All Expenses</option>
              <option value="Personal">Personal Expenses</option>

              {groups.map((group) => (
                <option key={group.id} value={String(group.id)}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>

          <div className="report-filter-field">
            <label htmlFor="report-start-date">From</label>
            <input
              id="report-start-date"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>

          <div className="report-filter-field">
            <label htmlFor="report-end-date">To</label>
            <input
              id="report-end-date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>

          <button
            className="report-clear-btn"
            type="button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        </div>
      </div>

      {/* 2. SUMMARY CARDS */}
      <div className="report-summary-grid">
        <div className="report-summary-card">
          <span>Total Expenses</span>
          <h2>{formatMoney(totalExpenses)}</h2>
        </div>

        <div className="report-summary-card">
          <span>Transactions</span>
          <h2>{transactionCount}</h2>
        </div>

        <div className="report-summary-card">
          <span>Average Expense</span>
          <h2>{formatMoney(averageExpense)}</h2>
        </div>

        <div className="report-summary-card">
          <span>Highest Expense</span>
          <h2>{formatMoney(highestExpense)}</h2>
        </div>
      </div>

      {/* 3. CATEGORY SPENDING PIE CHART */}
      <section className="dashboard-card report-section">
        <div className="card-header">
          <div>
            <h3>Category Spending</h3>
            <p>Spending distribution across expense categories</p>
          </div>
        </div>

        <PieChart
          data={categoryData}
          total={totalExpenses}
          formatMoney={formatMoney}
        />
      </section>

      {/* 4. GROUP SPENDING PIE CHART */}
      <section className="dashboard-card report-section">
        <div className="card-header">
          <div>
            <h3>Group Spending</h3>
            <p>Compare personal and group expenses</p>
          </div>
        </div>

        <PieChart
          data={groupData}
          total={totalExpenses}
          formatMoney={formatMoney}
        />
      </section>

      {/* 5. TRANSACTIONS TABLE */}
      <section className="dashboard-card report-section">
        <div className="card-header">
          <div>
            <h3>Transactions</h3>
            <p>Expenses included in this report</p>
          </div>
        </div>

        {filteredExpenses.length > 0 ? (
          <div className="report-table-wrapper">
            <table className="report-transactions-table">
              <thead>
                <tr>
                  <th>Expense</th>
                  <th>Category</th>
                  <th>Group</th>
                  <th>Date</th>
                  <th className="report-amount-cell">Amount</th>
                </tr>
              </thead>

              <tbody>
                {[...filteredExpenses]
                  .sort((a, b) =>
                    String(b.date || "").localeCompare(
                      String(a.date || "")
                    )
                  )
                  .map((expense, index) => {
                    const groupId = getExpenseGroupId(expense);

                    return (
                      <tr
                        key={
                          expense.id ??
                          `${expense.title}-${index}`
                        }
                      >
                        <td>
                          {expense.title ||
                            expense.description ||
                            "Expense"}
                        </td>

                        <td>{expense.category || "Other"}</td>

                        <td>
                          {groupId == null
                            ? "Personal"
                            : getGroupName(groupId)}
                        </td>

                        <td>
                          {String(expense.date || "—").slice(0, 10)}
                        </td>

                        <td className="report-amount-cell">
                          {formatMoney(getExpenseAmount(expense))}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-report">
            <p>No transactions found for the selected filters.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export default Reports;
