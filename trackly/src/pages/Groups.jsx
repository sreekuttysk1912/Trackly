
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

function loadCurrentUser() {
  try {
    return JSON.parse(
      localStorage.getItem("trackly-current-user") || "null"
    );
  } catch {
    return null;
  }
}

function Groups() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [currentUser, setCurrentUser] = useState(loadCurrentUser);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [search, setSearch] = useState("");

  const [invitations, setInvitations] = useState([]);
  const [invitationEmail, setInvitationEmail] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [invitationLoading, setInvitationLoading] = useState(false);
  const [invitationMessage, setInvitationMessage] = useState("");
  const [invitationError, setInvitationError] = useState("");

  const currentUserName = currentUser?.name?.trim() || "User";
  const currentUserId = currentUser?.id;
  const currentUserEmail = currentUser?.email?.trim().toLowerCase();

  const money = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      maximumFractionDigits: 2,
    })}`;

  // Load only groups associated with the current account.
  const fetchGroups = useCallback(async (userOverride) => {
    const user = userOverride || loadCurrentUser();

    if (!user?.id) {
      setGroups([]);
      setLoadingGroups(false);
      return;
    }

    setLoadingGroups(true);

    try {
      const response = await api.get("groups/", {
        params: { user_id: String(user.id) },
      });

      const data = Array.isArray(response.data)
        ? response.data
        : Array.isArray(response.data?.results)
          ? response.data.results
          : [];

      const normalizedGroups = data.map((group) => ({
        ...group,
        members: Array.isArray(group.members)
          ? group.members.map((member) => ({
              ...member,
              userId: member.user_id ?? member.userId,
            }))
          : [],
        expenses: Number(group.expense_count) || 0,
        budget: Number(group.budget) || 0,
        spent: Number(group.spent) || 0,
      }));

      setGroups(normalizedGroups);
    } catch (error) {
      console.error("Error loading groups:", error.response?.data || error);
      setGroups([]);
      alert(
        "Could not load groups. Please check that the Django server is running."
      );
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  const fetchInvitations = useCallback(async (emailOverride) => {
    const email = (
      emailOverride || loadCurrentUser()?.email || ""
    ).trim().toLowerCase();

    if (!email) {
      setInvitations([]);
      return;
    }

    try {
      const response = await api.get("invitations/my/", {
        params: { email },
      });

      const data = response.data;
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.invitations)
            ? data.invitations
            : [];

      setInvitations(list);
    } catch (error) {
      console.error(
        "Error loading invitations:",
        error.response?.data || error
      );
    }
  }, []);

  useEffect(() => {
    const user = loadCurrentUser();
    setCurrentUser(user);

    fetchGroups(user);
    fetchInvitations(user?.email);

    const refreshData = () => {
      const latestUser = loadCurrentUser();
      setCurrentUser(latestUser);
      fetchGroups(latestUser);
      fetchInvitations(latestUser?.email);
    };

    window.addEventListener("focus", refreshData);

    return () => {
      window.removeEventListener("focus", refreshData);
    };
  }, [fetchGroups, fetchInvitations]);

  const getGroupSpent = (group) => Number(group.spent) || 0;

  const getGroupExpenseCount = (group) =>
    Number(group.expense_count ?? group.expenses) || 0;

  const isCurrentUserAdmin = (group) =>
    group.members.some(
      (member) =>
        member.role?.toLowerCase() === "admin" &&
        (
          (currentUserId &&
            member.userId &&
            String(member.userId) === String(currentUserId)) ||
          member.name?.trim().toLowerCase() ===
            currentUserName.toLowerCase()
        )
    );

  // Create a group.
  const handleCreateGroup = async (event) => {
    event.preventDefault();
    const name = groupName.trim();

    if (!name) {
      alert("Please enter a group name.");
      return;
    }

    if (!currentUser?.id) {
      alert("Please log in before creating a group.");
      return;
    }

    setSaving(true);

    try {
      const response = await api.post("groups/", {
        name,
        description: description.trim(),
        admin_name: currentUserName,
        admin_user_id: String(currentUserId),
        budget: 0,
      });

      setGroupName("");
      setDescription("");
      setShowCreateModal(false);

      await fetchGroups(currentUser);

      alert(
        `Group created successfully!\nGroup Code: ${response.data.code}`
      );
    } catch (error) {
      console.error("Error creating group:", error.response?.data || error);

      const details = error.response?.data;
      const message =
        details?.error ||
        (details && typeof details === "object"
          ? Object.entries(details)
              .map(([field, messages]) =>
                `${field}: ${
                  Array.isArray(messages)
                    ? messages.join(", ")
                    : String(messages)
                }`
              )
              .join("\n")
          : "Could not create the group. Please try again.");

      alert(message);
    } finally {
      setSaving(false);
    }
  };

  // Join a group using its code.
  const handleJoinGroup = async (event) => {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();

    if (!code) {
      alert("Please enter a group code.");
      return;
    }

    if (!currentUser?.id) {
      alert("Please log in before joining a group.");
      return;
    }

    setSaving(true);

    try {
      const response = await api.post("groups/join/", {
        code,
        name: currentUserName,
        user_id: String(currentUserId),
      });

      setJoinCode("");
      setShowJoinModal(false);
      await fetchGroups(currentUser);

      alert(
        response.data.message ||
          `Successfully joined ${response.data.group?.name || "the group"}!`
      );
    } catch (error) {
      console.error("Error joining group:", error.response?.data || error);
      alert(
        error.response?.data?.error ||
          "Could not join the group. Please check the code and try again."
      );
    } finally {
      setSaving(false);
    }
  };

  // Delete a group.
  const deleteGroup = async (group) => {
    if (!isCurrentUserAdmin(group)) {
      alert("Only the group admin can delete this group.");
      return;
    }

    if (!window.confirm(`Delete "${group.name}"? This cannot be undone.`)) {
      return;
    }

    try {
      await api.delete(`groups/${group.id}/`, {
        params: { user_id: String(currentUserId) },
      });

      setGroups((previous) =>
        previous.filter((item) => String(item.id) !== String(group.id))
      );

      alert("Group deleted successfully.");
    } catch (error) {
      console.error("Error deleting group:", error.response?.data || error);
      alert(
        error.response?.data?.detail ||
          error.response?.data?.error ||
          "Could not delete the group."
      );
    }
  };

  // Update group budget.
  const updateGroupBudget = async (group) => {
    if (!isCurrentUserAdmin(group)) {
      alert("Only the group admin can update the budget.");
      return;
    }

    const enteredBudget = window.prompt(
      `Enter the budget for ${group.name}:`,
      String(group.budget || 0)
    );

    if (enteredBudget === null) return;

    const budget = Number(enteredBudget);

    if (
      enteredBudget.trim() === "" ||
      !Number.isFinite(budget) ||
      budget < 0
    ) {
      alert("Please enter a valid non-negative budget.");
      return;
    }

    try {
      await api.patch(
        `groups/${group.id}/budget/`,
        { budget },
        { params: { user_id: String(currentUserId) } }
      );

      await fetchGroups(currentUser);
      alert("Group budget updated successfully.");
    } catch (error) {
      console.error("Error updating budget:", error.response?.data || error);
      alert(
        error.response?.data?.detail ||
          error.response?.data?.error ||
          "Could not update the group budget."
      );
    }
  };

  const copyGroupCode = async (code) => {
    if (!code) {
      alert("This group does not have a code.");
      return;
    }

    try {
      if (!navigator.clipboard?.writeText) {
        alert(`Group code: ${code}`);
        return;
      }

      await navigator.clipboard.writeText(code);
      alert("Group code copied!");
    } catch {
      alert(`Group code: ${code}`);
    }
  };

  const openInviteModal = (group) => {
    setSelectedGroup(group);
    setInvitationEmail("");
    setInvitationMessage("");
    setInvitationError("");
    setShowInviteModal(true);
  };

  // Send a group invitation.
  const handleSendInvitation = async (event) => {
    event.preventDefault();

    const email = invitationEmail.trim().toLowerCase();

    if (!selectedGroup || !email) {
      setInvitationError("Please enter the recipient's email.");
      return;
    }

    if (email === currentUserEmail) {
      setInvitationError("You cannot invite yourself.");
      return;
    }

    if (!isCurrentUserAdmin(selectedGroup)) {
      setInvitationError("Only the group admin can send invitations.");
      return;
    }

    setInvitationLoading(true);
    setInvitationError("");
    setInvitationMessage("");

    try {
      const response = await api.post("invitations/send/", {
        group_id: selectedGroup.id,
        email,
        admin_user_id: String(currentUserId),
      });

      setInvitationMessage(
        response.data.message || "Invitation created successfully."
      );

      setInvitationEmail("");
      await fetchInvitations(currentUserEmail);
    } catch (error) {
      console.error("Error sending invitation:", error.response?.data || error);

      setInvitationError(
        error.response?.data?.error ||
          "Could not send invitation. Check the email and your group admin role."
      );
    } finally {
      setInvitationLoading(false);
    }
  };

  // Accept or reject an invitation.
  const handleInvitationResponse = async (invitation, decision) => {
    if (!currentUserEmail) {
      setInvitationError("Your account email was not found. Please log in again.");
      return;
    }

    setInvitationError("");
    setInvitationMessage("");

    try {
      const response = await api.post(
        `invitations/${invitation.id}/respond/`,
        {
          email: currentUserEmail,
          decision,
        }
      );

      setInvitationMessage(
        response.data.message ||
          (decision === "accept"
            ? "Invitation accepted successfully."
            : "Invitation rejected.")
      );

      await fetchInvitations(currentUserEmail);
      await fetchGroups(currentUser);
    } catch (error) {
      console.error(
        "Error responding to invitation:",
        error.response?.data || error
      );

      setInvitationError(
        error.response?.data?.error ||
          "Could not respond to this invitation."
      );
    }
  };

  const filteredGroups = groups.filter((group) => {
    const query = search.trim().toLowerCase();

    return (
      (group.name || "").toLowerCase().includes(query) ||
      (group.description || "").toLowerCase().includes(query) ||
      (group.code || "").toLowerCase().includes(query)
    );
  });

  const pendingInvitations = invitations.filter(
    (invitation) =>
      String(invitation.status || "").toLowerCase() === "pending"
  );

  const totalMemberships = groups.reduce(
    (total, group) => total + group.members.length,
    0
  );

  const totalGroupBudget = groups.reduce(
    (total, group) => total + (Number(group.budget) || 0),
    0
  );

  return (
    <div className="groups-page groups-modern">
      <section className="groups-hero">
        <div>
          <span className="groups-eyebrow">
            <i className="bi bi-people-fill"></i> SHARED FINANCES
          </span>
          <h1>My Groups</h1>
          <p>
            Manage shared expenses, track group budgets, and stay connected.
          </p>
        </div>

        <div className="groups-hero-actions">
          <button
            type="button"
            className="groups-secondary-btn"
            onClick={() => setShowJoinModal(true)}
          >
            <i className="bi bi-box-arrow-in-right"></i> Join Group
          </button>

          <button
            type="button"
            className="groups-primary-btn"
            onClick={() => setShowCreateModal(true)}
          >
            <i className="bi bi-plus-lg"></i> Create Group
          </button>
        </div>
      </section>

      <section className="groups-overview">
        <div className="groups-overview-card">
          <span className="groups-overview-icon overview-purple">
            <i className="bi bi-people"></i>
          </span>
          <div>
            <small>Total Groups</small>
            <strong>{groups.length}</strong>
          </div>
        </div>

        <div className="groups-overview-card">
          <span className="groups-overview-icon overview-green">
            <i className="bi bi-person-check"></i>
          </span>
          <div>
            <small>Total Memberships</small>
            <strong>{totalMemberships}</strong>
          </div>
        </div>

        <div className="groups-overview-card">
          <span className="groups-overview-icon overview-orange">
            <i className="bi bi-wallet2"></i>
          </span>
          <div>
            <small>Combined Group Budget</small>
            <strong>{money(totalGroupBudget)}</strong>
          </div>
        </div>
      </section>

      <section className="groups-invitations" style={{ marginBottom: "28px" }}>
        <div className="groups-toolbar">
          <div>
            <h2>
              <i className="bi bi-envelope-paper"></i> Group Invitations
            </h2>
            <p>View and respond to invitations you've received.</p>
          </div>

          <span className="invitation-count">
            {pendingInvitations.length} pending
          </span>
        </div>

        {invitationMessage && !showInviteModal && (
          <p role="status" style={{ color: "green" }}>
            {invitationMessage}
          </p>
        )}

        {invitationError && !showInviteModal && (
          <p role="alert" style={{ color: "red" }}>
            {invitationError}
          </p>
        )}

        {pendingInvitations.length === 0 ? (
          <div
            className="groups-empty-state"
            style={{ padding: "22px", marginBottom: "12px" }}
          >
            <i className="bi bi-envelope-open" style={{ fontSize: "28px" }}></i>
            <p>You have no pending group invitations.</p>
          </div>
        ) : (
          pendingInvitations.map((invitation) => (
            <article
              key={invitation.id}
              className="group-card"
              style={{ padding: "18px", marginBottom: "12px" }}
            >
              <h3>
                {invitation.group_name ||
                  invitation.group?.name ||
                  "Group invitation"}
              </h3>

              <p>
                Invited by: {invitation.invited_by_name || "Group admin"}
              </p>

              <p>Status: {invitation.status}</p>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="groups-primary-btn"
                  onClick={() => handleInvitationResponse(invitation, "accept")}
                >
                  <i className="bi bi-check-lg"></i> Accept
                </button>

                <button
                  type="button"
                  className="groups-secondary-btn"
                  onClick={() => handleInvitationResponse(invitation, "reject")}
                >
                  <i className="bi bi-x-lg"></i> Reject
                </button>
              </div>
            </article>
          ))
        )}

        <button
          type="button"
          className="groups-secondary-btn"
          onClick={() => fetchInvitations(currentUserEmail)}
        >
          <i className="bi bi-arrow-clockwise"></i> Refresh Invitations
        </button>
      </section>

      <section className="groups-toolbar">
        <div>
          <h2>Your Groups</h2>
          <p>
            {groups.length} group{groups.length === 1 ? "" : "s"} in Trackly
          </p>
        </div>

        <div className="groups-search">
          <i className="bi bi-search"></i>
          <input
            type="search"
            placeholder="Search groups or codes..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </section>

      {loadingGroups ? (
        <div className="groups-empty-state">
          <p>Loading groups...</p>
        </div>
      ) : filteredGroups.length > 0 ? (
        <section className="groups-grid groups-modern-grid">
          {filteredGroups.map((group, index) => {
            const budget = Number(group.budget) || 0;
            const spent = getGroupSpent(group);
            const remaining = budget - spent;
            const progress =
              budget > 0 ? Math.round((spent / budget) * 100) : 0;
            const isAdmin = isCurrentUserAdmin(group);

            return (
              <article className="group-card group-modern-card" key={group.id}>
                <div className="group-modern-top">
                  <div className={`group-modern-icon group-color-${index % 4}`}>
                    <i className="bi bi-people-fill"></i>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      className="group-delete-icon"
                      aria-label={`Delete ${group.name}`}
                      title="Delete group"
                      onClick={() => deleteGroup(group)}
                    >
                      <i className="bi bi-trash3"></i>
                    </button>
                  )}
                </div>

                <div className="group-modern-title">
                  <h3>{group.name}</h3>
                  <p>{group.description || "Shared group expenses"}</p>
                </div>

                <div className="group-modern-stats">
                  <div>
                    <i className="bi bi-people"></i>
                    <span>{group.members.length} members</span>
                  </div>
                  <div>
                    <i className="bi bi-receipt"></i>
                    <span>{getGroupExpenseCount(group)} expenses</span>
                  </div>
                </div>

                <div className="group-modern-members">
                  <div className="group-modern-section-heading">
                    <strong>Members</strong>
                    <span>{group.members.length}/10</span>
                  </div>

                  <div className="group-modern-avatar-row">
                    {group.members.slice(0, 5).map((member, memberIndex) => (
                      <div
                        className="group-modern-avatar"
                        key={`${member.userId || member.name}-${memberIndex}`}
                        title={`${member.name} · ${member.role}`}
                      >
                        {member.name?.charAt(0).toUpperCase() || "M"}
                      </div>
                    ))}

                    {group.members.length > 5 && (
                      <span className="group-avatar-more">
                        +{group.members.length - 5}
                      </span>
                    )}

                    <span className="group-member-names">
                      {group.members
                        .slice(0, 2)
                        .map((member) => member.name)
                        .join(", ")}
                      {group.members.length > 2 ? " and more" : ""}
                    </span>
                  </div>
                </div>

                <div className="group-modern-budget">
                  <div className="group-modern-budget-heading">
                    <span>Group Budget</span>

                    {isAdmin ? (
                      <button
                        type="button"
                        className="group-budget-edit"
                        onClick={() => updateGroupBudget(group)}
                        title="Edit group budget"
                      >
                        <i className="bi bi-pencil"></i>{" "}
                        {budget > 0 ? `${progress}%` : "Set budget"}
                      </button>
                    ) : (
                      <strong>{budget > 0 ? `${progress}%` : "Not set"}</strong>
                    )}
                  </div>

                  <div className="budget-progress group-modern-progress">
                    <div
                      className={`progress-bar ${
                        progress > 100 ? "group-budget-exceeded" : ""
                      }`}
                      style={{
                        width: `${Math.min(Math.max(progress, 0), 100)}%`,
                      }}
                    ></div>
                  </div>

                  <div className="group-modern-budget-values">
                    <strong>{money(spent)} spent</strong>
                    <span>{money(budget)} budget</span>
                    <span>
                      {remaining >= 0
                        ? `${money(remaining)} remaining`
                        : `${money(Math.abs(remaining))} exceeded`}
                    </span>
                  </div>
                </div>

                <div className="group-modern-code">
                  <div>
                    <small>GROUP CODE</small>
                    <strong>{group.code || "No code"}</strong>
                  </div>

                  <button
                    type="button"
                    title="Copy group code"
                    onClick={() => copyGroupCode(group.code)}
                  >
                    <i className="bi bi-copy"></i>
                  </button>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    className="groups-secondary-btn"
                    style={{ width: "100%", marginBottom: "10px" }}
                    onClick={() => openInviteModal(group)}
                  >
                    <i className="bi bi-envelope-plus"></i> Invite Member
                  </button>
                )}

                <button
                  type="button"
                  className="group-modern-view-btn"
                  onClick={() => navigate(`/groups/${group.id}`)}
                >
                  View Group <i className="bi bi-arrow-right"></i>
                </button>
              </article>
            );
          })}
        </section>
      ) : (
        <div className="groups-empty-state">
          <div className="groups-empty-icon">
            <i className="bi bi-people"></i>
          </div>

          <h3>{search ? "No matching groups" : "No groups yet"}</h3>
          <p>
            {search
              ? "Try another group name or code."
              : "Create a group or join one with a group code to get started."}
          </p>

          {!search && (
            <button
              type="button"
              className="groups-primary-btn"
              onClick={() => setShowCreateModal(true)}
            >
              <i className="bi bi-plus-lg"></i> Create your first group
            </button>
          )}
        </div>
      )}

      {/* Create Group Modal */}
      {showCreateModal && (
        <div
          className="modal-overlay groups-modern-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowCreateModal(false);
            }
          }}
        >
          <div className="group-modal groups-modern-modal">
            <div className="groups-modal-heading">
              <div className="groups-modal-icon">
                <i className="bi bi-people-fill"></i>
              </div>

              <button
                type="button"
                className="groups-modal-close"
                aria-label="Close"
                disabled={saving}
                onClick={() => setShowCreateModal(false)}
              >
                <i className="bi bi-x-lg"></i>
              </button>

              <h2>Create a Group</h2>
              <p>Bring everyone together to track shared expenses.</p>
            </div>

            <form onSubmit={handleCreateGroup}>
              <div className="form-group">
                <label htmlFor="groupName">Group Name</label>
                <input
                  id="groupName"
                  type="text"
                  placeholder="e.g. College Friends"
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                  maxLength={100}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="groupDescription">Description</label>
                <textarea
                  id="groupDescription"
                  placeholder="What is this group for?"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  maxLength={200}
                ></textarea>
              </div>

              <div className="groups-modal-note">
                <i className="bi bi-info-circle"></i>
                You will be the admin of the group you create. Each group can
                have up to 10 members.
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="create-btn" disabled={saving}>
                  <i className="bi bi-plus-lg"></i>{" "}
                  {saving ? "Creating..." : "Create Group"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join Group Modal */}
      {showJoinModal && (
        <div
          className="modal-overlay groups-modern-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowJoinModal(false);
            }
          }}
        >
          <div className="group-modal groups-modern-modal">
            <div className="groups-modal-heading">
              <div className="groups-modal-icon groups-join-icon">
                <i className="bi bi-box-arrow-in-right"></i>
              </div>

              <button
                type="button"
                className="groups-modal-close"
                aria-label="Close"
                disabled={saving}
                onClick={() => setShowJoinModal(false)}
              >
                <i className="bi bi-x-lg"></i>
              </button>

              <h2>Join a Group</h2>
              <p>Enter the code shared by the group admin.</p>
            </div>

            <form onSubmit={handleJoinGroup}>
              <div className="form-group">
                <label htmlFor="joinCode">Group Code</label>
                <input
                  id="joinCode"
                  type="text"
                  placeholder="Enter group code"
                  value={joinCode}
                  onChange={(event) =>
                    setJoinCode(event.target.value.toUpperCase())
                  }
                  maxLength={10}
                  required
                />
              </div>

              <div className="groups-modal-note">
                <i className="bi bi-shield-check"></i>
                Groups can have up to 10 members.
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowJoinModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="create-btn" disabled={saving}>
                  <i className="bi bi-box-arrow-in-right"></i>{" "}
                  {saving ? "Joining..." : "Join Group"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite Member Modal */}
      {showInviteModal && selectedGroup && (
        <div
          className="modal-overlay groups-modern-overlay"
          onClick={(event) => {
            if (
              event.target === event.currentTarget &&
              !invitationLoading
            ) {
              setShowInviteModal(false);
            }
          }}
        >
          <div className="group-modal groups-modern-modal">
            <div className="groups-modal-heading">
              <div className="groups-modal-icon">
                <i className="bi bi-envelope-plus"></i>
              </div>

              <button
                type="button"
                className="groups-modal-close"
                aria-label="Close"
                disabled={invitationLoading}
                onClick={() => setShowInviteModal(false)}
              >
                <i className="bi bi-x-lg"></i>
              </button>

              <h2>Invite a Member</h2>
              <p>Invite someone to join {selectedGroup.name}.</p>
            </div>

            <form onSubmit={handleSendInvitation}>
              <div className="form-group">
                <label htmlFor="invitationEmail">Member's Email</label>
                <input
                  id="invitationEmail"
                  type="email"
                  placeholder="Enter registered email address"
                  value={invitationEmail}
                  onChange={(event) =>
                    setInvitationEmail(event.target.value)
                  }
                  required
                />
              </div>

              {invitationMessage && (
                <p role="status" style={{ color: "green" }}>
                  {invitationMessage}
                </p>
              )}

              {invitationError && (
                <p role="alert" style={{ color: "red" }}>
                  {invitationError}
                </p>
              )}

              <div className="groups-modal-note">
                <i className="bi bi-info-circle"></i>
                The invited person must have a registered Trackly account.
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  disabled={invitationLoading}
                  onClick={() => setShowInviteModal(false)}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="create-btn"
                  disabled={invitationLoading}
                >
                  <i className="bi bi-send"></i>{" "}
                  {invitationLoading ? "Sending..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Groups;
