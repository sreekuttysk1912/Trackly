
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function ScanReceipt() {
  const navigate = useNavigate();

  const [receipt, setReceipt] = useState(null);
  const [preview, setPreview] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState("");
  const [rawText, setRawText] = useState("");

  const [expense, setExpense] = useState({
    title: "",
    amount: "",
    category: "Food",
    date: new Date().toISOString().slice(0, 10),
    payment: "UPI",
  });

  const getCurrentUser = () => {
    try {
      return JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
    } catch {
      return null;
    }
  };

  // Load groups from the Django API, not localStorage.
  useEffect(() => {
    let cancelled = false;

    const loadGroups = async () => {
      const currentUser = getCurrentUser();

      if (!currentUser?.id) {
        setGroups([]);
        return;
      }

      try {
        const response = await api.get("groups/", {
          params: { user_id: currentUser.id },
        });

        const data = response.data;
        const groupList = Array.isArray(data)
          ? data
          : data?.results || [];

        if (!cancelled) {
          setGroups(groupList);
        }
      } catch (error) {
        console.error("Could not load groups:", error);

        if (!cancelled) {
          setGroups([]);
        }
      }
    };

    loadGroups();

    return () => {
      cancelled = true;
    };
  }, []);

  // Release image preview URLs when they are replaced or the page closes.
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      alert("Please select a JPG, PNG, or WEBP image.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("Please select an image smaller than 10 MB.");
      return;
    }

    setReceipt(file);
    setPreview(URL.createObjectURL(file));
    setScanned(false);
    setRawText("");
    setGroupId("");

    setExpense({
      title: "",
      amount: "",
      category: "Food",
      date: new Date().toISOString().slice(0, 10),
      payment: "UPI",
    });
  };

  // OCR runs on the Django backend using your local Tesseract installation.
  const handleScan = async () => {
    if (!receipt) {
      alert("Please upload a receipt first.");
      return;
    }

    setScanning(true);
    setScanned(false);

    try {
      const formData = new FormData();
      formData.append("receipt", receipt);

      const response = await api.post("ocr/scan/", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        timeout: 60000,
      });

      const data = response.data || {};

      setRawText(data.raw_text || "");

      setExpense((previous) => ({
        ...previous,
        title: data.merchant || "",
        amount:
          data.amount !== null && data.amount !== undefined
            ? String(data.amount)
            : "",
        date: data.date || new Date().toISOString().slice(0, 10),
        category: "Food",
        payment: "UPI",
      }));

      setScanned(true);

      if (!data.amount) {
        alert(
          "The receipt was scanned, but the total could not be identified confidently. Please enter the correct amount manually."
        );
      }
    } catch (error) {
      console.error("Receipt OCR failed:", error);

      const message =
        error.response?.data?.error ||
        error.response?.data?.detail ||
        error.response?.data?.message;

      alert(
        message ||
          "Could not scan the receipt. Check that Django is running and the OCR endpoint is configured."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setExpense((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const getCategoryIcon = (category) => {
    const icons = {
      Food: "🍔",
      Shopping: "🛒",
      Transport: "🚕",
      Bills: "💡",
      Entertainment: "🎬",
      Health: "💊",
      Education: "📚",
      Travel: "✈️",
      Other: "💰",
    };

    return icons[category] || "💰";
  };

  const handleAddExpense = async () => {
    const currentUser = getCurrentUser();

    if (!currentUser?.id) {
      alert("Please log in before adding an expense.");
      navigate("/login");
      return;
    }

    if (
      !expense.title.trim() ||
      expense.title.trim().length > 200 ||
      expense.amount === "" ||
      !Number.isFinite(Number(expense.amount)) ||
      Number(expense.amount) <= 0 ||
      !expense.date
    ) {
      alert("Please enter a valid title, amount, and date.");
      return;
    }

    if (!scanned || !receipt) {
      alert("Please scan a receipt before adding the expense.");
      return;
    }

    const selectedGroup = groupId
      ? groups.find((group) => String(group.id) === groupId)
      : null;

    if (groupId && !selectedGroup) {
      alert("Please select a valid group.");
      return;
    }

    // The backend requires GroupMember IDs in split_between.
    let splitBetween = [];

    if (selectedGroup) {
      const members = Array.isArray(selectedGroup.members)
        ? selectedGroup.members
        : [];

      const currentMembership = members.find(
        (member) =>
          String(member.user_id) === String(currentUser.id)
      );

      if (!currentMembership) {
        alert(
          "Your account is not listed as a member of this group. Please check the group membership."
        );
        return;
      }

      // This page has no member-selection control, so select all
      // group members by default for an equal split.
      splitBetween = members.map((member) => member.id);
    }

    const descriptionParts = [
      "Added from receipt scanning",
      `Payment method: ${expense.payment}`,
      `Receipt file: ${receipt.name}`,
    ];

    const payload = {
      title: expense.title.trim(),
      amount: Number(expense.amount).toFixed(2),
      category: expense.category,
      date: expense.date,
      user_id: String(currentUser.id),
      paid_by:
        currentUser.name || currentUser.username || "User",
      description: descriptionParts.join(" | "),
      group: selectedGroup ? selectedGroup.id : null,
      split_between: splitBetween,
    };

    setSaving(true);

    try {
      await api.post("expenses/", payload);

      alert("Expense saved successfully!");
      navigate("/expenses");
    } catch (error) {
      console.error("Could not save expense:", error);

      const responseData = error.response?.data;
      let message = "Could not save the expense. Please try again.";

      if (responseData) {
        if (typeof responseData === "string") {
          message = responseData;
        } else if (responseData.detail) {
          message = responseData.detail;
        } else {
          message = Object.entries(responseData)
            .map(([field, errors]) => {
              const detail = Array.isArray(errors)
                ? errors.join(", ")
                : typeof errors === "object"
                  ? JSON.stringify(errors)
                  : String(errors);

              return `${field}: ${detail}`;
            })
            .join("\n");
        }
      } else if (error.code === "ERR_NETWORK") {
        message =
          "Cannot connect to Django. Make sure the backend server is running.";
      }

      alert(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="scan-receipt-page">
      <div className="scan-header">
        <div>
          <h1>Scan Receipt</h1>
          <p>
            Upload a receipt and extract expense details automatically.
          </p>
        </div>
      </div>

      <div className="scan-container">
        <div className="receipt-card">
          <div className="card-heading">
            <h3>
              <i className="bi bi-receipt"></i> Upload Receipt
            </h3>
            <span>OCR</span>
          </div>

          {!preview ? (
            <label className="upload-area">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                hidden
              />

              <div className="upload-icon">
                <i className="bi bi-cloud-arrow-up"></i>
              </div>

              <h4>Upload your receipt</h4>
              <p>Select a receipt image from your device</p>

              <span className="choose-file-btn">
                Choose Receipt
              </span>

              <small>
                Supported formats: JPG, PNG, WEBP (max 10 MB)
              </small>
            </label>
          ) : (
            <div className="preview-container">
              <img
                src={preview}
                alt="Receipt Preview"
                className="receipt-preview"
              />

              <div className="preview-actions">
                <label className="change-receipt">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    hidden
                  />
                  <i className="bi bi-arrow-repeat"></i>
                  Change Receipt
                </label>

                <button
                  type="button"
                  className="scan-btn"
                  onClick={handleScan}
                  disabled={scanning || saving}
                >
                  {scanning ? (
                    <>
                      <span className="spinner"></span>
                      Scanning...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-magic"></i>
                      Scan Receipt
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="receipt-card">
          <div className="card-heading">
            <h3>
              <i className="bi bi-file-text"></i> Extracted Details
            </h3>

            {scanned && (
              <span className="success-badge">
                <i className="bi bi-check-circle"></i> Scanned
              </span>
            )}
          </div>

          {!scanned ? (
            <div className="empty-result">
              <div className="empty-icon">
                <i className="bi bi-file-earmark-text"></i>
              </div>

              <h4>No receipt scanned</h4>
              <p>
                Upload a receipt and click{" "}
                <strong>Scan Receipt</strong> to extract the details.
              </p>
            </div>
          ) : (
            <div className="expense-form">
              <div className="form-group">
                <label>Expense Title</label>
                <input
                  type="text"
                  name="title"
                  value={expense.title}
                  onChange={handleChange}
                  placeholder="Enter expense title"
                  maxLength={200}
                  required
                />
              </div>

              <div className="form-group">
                <label>Amount</label>
                <div className="amount-input">
                  <span>₹</span>
                  <input
                    type="number"
                    name="amount"
                    min="0.01"
                    step="0.01"
                    value={expense.amount}
                    onChange={handleChange}
                    placeholder="Check the bill total"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Category</label>
                <select
                  name="category"
                  value={expense.category}
                  onChange={handleChange}
                >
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

              <div className="form-group">
                <label>Date</label>
                <input
                  type="date"
                  name="date"
                  value={expense.date}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label>Payment Method</label>
                <select
                  name="payment"
                  value={expense.payment}
                  onChange={handleChange}
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Net Banking">Net Banking</option>
                </select>
              </div>

              <div className="form-group">
                <label>Group</label>
                <select
                  value={groupId}
                  onChange={(event) =>
                    setGroupId(event.target.value)
                  }
                >
                  <option value="">Personal / No Group</option>

                  {groups.map((group) => (
                    <option key={group.id} value={String(group.id)}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>

              {groupId && (
                <p>
                  The expense will be split equally between all members
                  returned by the group API.
                </p>
              )}

              <button
                type="button"
                className="add-expense-btn"
                onClick={handleAddExpense}
                disabled={saving || scanning}
              >
                <i className="bi bi-plus-circle"></i>
                {saving ? "Saving Expense..." : "Add Expense"}
              </button>

              {rawText && (
                <details>
                  <summary>View text detected from receipt</summary>
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {rawText}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="how-scan-works">
        <h3>How Receipt Scanning Works</h3>

        <div className="scan-steps">
          <div className="scan-step">
            <div className="step-number">1</div>
            <i className="bi bi-upload"></i>
            <h4>Upload</h4>
            <p>Upload a clear image of your receipt.</p>
          </div>

          <div className="scan-step">
            <div className="step-number">2</div>
            <i className="bi bi-cpu"></i>
            <h4>OCR Processing</h4>
            <p>Read text from your receipt image.</p>
          </div>

          <div className="scan-step">
            <div className="step-number">3</div>
            <i className="bi bi-pencil-square"></i>
            <h4>Verify</h4>
            <p>Check and edit the extracted details.</p>
          </div>

          <div className="scan-step">
            <div className="step-number">4</div>
            <i className="bi bi-check-circle"></i>
            <h4>Add Expense</h4>
            <p>Save the verified expense to Trackly.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ScanReceipt;
