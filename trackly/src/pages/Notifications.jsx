import React, { useCallback, useEffect, useState } from "react";
import api from "../api";

function Notifications() {
  const [invitations, setInvitations] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [popupNotification, setPopupNotification] = useState(null);

  let currentUser = null;

  try {
    currentUser = JSON.parse(
      localStorage.getItem("trackly-current-user") || "null"
    );
  } catch {
    currentUser = null;
  }

  const email = currentUser?.email;

  const loadData = useCallback(async () => {
    setError("");

    const errors = [];

    const invitationTask = (async () => {
      if (!email) {
        throw new Error("Your email was not found. Please log in again.");
      }

      const response = await api.get(
        `invitations/my/?email=${encodeURIComponent(email)}`
      );

      const data = response.data;

      setInvitations(
        Array.isArray(data) ? data : data?.results || []
      );
    })();

    const notificationTask = (async () => {
      const response = await api.get("notifications/");
      const data = response.data;

      const loadedNotifications = Array.isArray(data)
        ? data
        : data?.results || [];

      setNotifications(loadedNotifications);

      const unreadBudgetAlert = loadedNotifications.find(
        (notification) =>
          !notification.is_read &&
          (
            notification.notification_type === "budget_exceeded" ||
            notification.notification_type === "group_budget_exceeded"
          )
      );

      setPopupNotification(unreadBudgetAlert || null);
    })();

    const results = await Promise.allSettled([
      invitationTask,
      notificationTask,
    ]);

    if (results[0].status === "rejected") {
      errors.push(
        results[0].reason?.response?.data?.error ||
          results[0].reason?.message ||
          "Could not load group invitations."
      );
    }

    if (results[1].status === "rejected") {
      errors.push(
        results[1].reason?.response?.data?.error ||
          "Could not load backend notifications."
      );
    }

    if (errors.length) {
      setError(errors.join(" "));
    }

    setLoading(false);
  }, [email]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function respondToInvitation(invitationId, decision) {
    try {
      setMessage("");
      setError("");

      await api.post(`invitations/${invitationId}/respond/`, {
        email,
        decision,
      });

      setMessage(
        decision === "accept"
          ? "Invitation accepted successfully!"
          : "Invitation rejected."
      );

      await loadData();
    } catch (err) {
      setError(
        err.response?.data?.error ||
          "Could not respond to this invitation."
      );
    }
  }

  async function markAsRead(notificationId) {
    try {
      await api.post(`notifications/${notificationId}/read/`);

      setNotifications((previous) =>
        previous.map((notification) =>
          notification.id === notificationId
            ? { ...notification, is_read: true }
            : notification
        )
      );

      setPopupNotification((previous) =>
        previous?.id === notificationId ? null : previous
      );
    } catch (err) {
      setError(
        err.response?.data?.error ||
          "Could not mark the notification as read."
      );
    }
  }

  if (loading) {
    return (
      <div className="notifications-page">
        <h2>Loading notifications...</h2>
      </div>
    );
  }

  return (
    <div className="notifications-page">
      <h1>Notifications</h1>

      <p>
        View your budget alerts and manage your group invitations.
      </p>

      {popupNotification && (
        <div
          role="alert"
          style={{
            position: "fixed",
            top: "20px",
            right: "20px",
            zIndex: 9999,
            width: "min(360px, calc(100vw - 40px))",
            boxSizing: "border-box",
            padding: "18px",
            borderRadius: "10px",
            background: "#fff7ed",
            color: "#7c2d12",
            border: "1px solid #fdba74",
            boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
          }}
        >
          <h3 style={{ marginTop: 0 }}>
            {popupNotification.title}
          </h3>

          <p>{popupNotification.message}</p>

          <div
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={() => setPopupNotification(null)}
            >
              Dismiss
            </button>

            <button
              type="button"
              onClick={() => markAsRead(popupNotification.id)}
            >
              Mark as read
            </button>
          </div>
        </div>
      )}

      {message && (
        <p role="status" style={{ color: "green" }}>
          {message}
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: "red" }}>
          {error}
        </p>
      )}

      <section style={{ marginBottom: "28px" }}>
        <h2>Your Alerts</h2>

        {notifications.length === 0 ? (
          <p>No alerts to display.</p>
        ) : (
          notifications.map((notification) => (
            <div
              key={notification.id}
              style={{
                border: "1px solid #ddd",
                borderRadius: "8px",
                padding: "16px",
                marginBottom: "12px",
                background: notification.is_read
                  ? "transparent"
                  : "rgba(245, 158, 11, 0.08)",
              }}
            >
              <h3>{notification.title}</h3>

              <p>{notification.message}</p>

              <small>
                {notification.created_at
                  ? new Date(
                      notification.created_at
                    ).toLocaleString()
                  : ""}
              </small>

              {!notification.is_read && (
                <div style={{ marginTop: "12px" }}>
                  <button
                    type="button"
                    onClick={() => markAsRead(notification.id)}
                  >
                    Mark as read
                  </button>
                </div>
              )}

              {notification.is_read && <p>Read</p>}
            </div>
          ))
        )}
      </section>

      <section>
        <h2>Group Invitations</h2>

        {invitations.length === 0 ? (
          <p>You have no group invitations.</p>
        ) : (
          invitations.map((invitation) => (
            <div
              key={invitation.id}
              style={{
                border: "1px solid #ddd",
                borderRadius: "8px",
                padding: "16px",
                marginBottom: "12px",
              }}
            >
              <h3>
                {invitation.group_name ||
                  invitation.group?.name ||
                  "Group invitation"}
              </h3>

              <p>
                Invited by:{" "}
                {invitation.invited_by_name || "Group admin"}
              </p>

              <p>Status: {invitation.status}</p>

              {invitation.status === "Pending" && (
                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() =>
                      respondToInvitation(invitation.id, "accept")
                    }
                  >
                    Accept
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      respondToInvitation(invitation.id, "reject")
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </section>

      <button
        type="button"
        onClick={() => {
          setLoading(true);
          loadData();
        }}
        style={{ marginTop: "20px" }}
      >
        Refresh
      </button>
    </div>
  );
}

export default Notifications;