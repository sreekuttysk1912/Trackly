import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

const defaultProfile = {
  name: "",
  email: "",
  phone: "",
  location: "Kerala, India",
  bio: "Managing group expenses easily with Trackly.",
};

function getList(response) {
  const data = response?.data;

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;

  return [];
}

function Profile() {
  const navigate = useNavigate();

  const [profile, setProfile] = useState(defaultProfile);
  const [formData, setFormData] = useState(defaultProfile);
  const [groups, setGroups] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [userId] = useState(() => {
    try {
      const user = JSON.parse(
        localStorage.getItem("trackly-current-user") || "null"
      );
      return user?.id ?? user?.user_id ?? null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      setError("");

      const results = await Promise.allSettled([
        api.get("profile/"),
        userId
          ? api.get("expenses/", { params: { user_id: userId } })
          : Promise.resolve({ data: [] }),
        userId
          ? api.get("groups/", { params: { user_id: userId } })
          : Promise.resolve({ data: [] }),
      ]);

      if (cancelled) return;

      const profileResult = results[0];
      const expensesResult = results[1];
      const groupsResult = results[2];

      if (profileResult.status === "fulfilled") {
        const data = profileResult.value.data;

        const loadedProfile = {
          name: data.name || "",
          email: data.email || "",
          phone: data.phone || "",
          location: data.location || "",
          bio: data.bio || "",
        };

        setProfile(loadedProfile);
        setFormData(loadedProfile);
      } else {
        setError(
          profileResult.reason?.response?.data?.detail ||
            "Could not load profile details. Please check your login."
        );
      }

      if (expensesResult.status === "fulfilled") {
        setExpenses(getList(expensesResult.value));
      }

      if (groupsResult.status === "fulfilled") {
        setGroups(getList(groupsResult.value));
      }

      setLoading(false);
    }

    loadProfile().catch(() => {
      if (!cancelled) {
        setError("Unable to connect to the backend. Please try again.");
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  function handleChange(event) {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function handleEdit() {
    setFormData({ ...profile });
    setError("");
    setMessage("");
    setIsEditing(true);
  }

  function handleCancel() {
    setFormData({ ...profile });
    setIsEditing(false);
    setError("");
    setMessage("");
  }

  async function handleSave(event) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await api.put("profile/", formData);

      const savedProfile = {
        name: response.data.name ?? formData.name,
        email: response.data.email ?? formData.email,
        phone: response.data.phone ?? formData.phone,
        location: response.data.location ?? formData.location,
        bio: response.data.bio ?? formData.bio,
      };

      setProfile(savedProfile);
      setFormData(savedProfile);
      setIsEditing(false);
      setMessage("Profile updated successfully!");

      try {
        const storedUser = JSON.parse(
          localStorage.getItem("trackly-current-user") || "null"
        );

        if (storedUser) {
          localStorage.setItem(
            "trackly-current-user",
            JSON.stringify({
              ...storedUser,
              name: savedProfile.name,
              email: savedProfile.email,
            })
          );
        }
      } catch {
        // The profile has already been saved to the backend.
      }
    } catch (err) {
      const data = err.response?.data;

      setError(
        data?.error ||
          data?.detail ||
          "Could not save your profile. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const totalSpending = expenses.reduce((total, expense) => {
    const amount = Number(expense.user_share ?? expense.amount ?? 0);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);

  function money(amount) {
    return Number(amount || 0).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });
  }

  if (loading) {
    return (
      <div className="profile-page">
        <div className="profile-main-card">
          <p>Loading your profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page profile-modern">
      <div className="profile-header">
        <div>
          <h1>My Profile</h1>
          <p>Manage your personal information and Trackly account.</p>
        </div>

        {!isEditing ? (
          <button
            type="button"
            className="edit-profile-btn"
            onClick={handleEdit}
          >
            Edit Profile
          </button>
        ) : (
          <button
            type="button"
            className="edit-profile-btn"
            onClick={handleCancel}
            disabled={saving}
          >
            Cancel
          </button>
        )}
      </div>

      {error && (
        <div className="profile-message profile-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="profile-message profile-success" role="status">
          {message}
        </div>
      )}

      <section className="profile-main-card">
        <div className="profile-banner">
          <div className="profile-avatar">
            {(profile.name || profile.email || "U")
              .trim()
              .charAt(0)
              .toUpperCase()}
          </div>

          <div className="profile-banner-info">
            <h2>{profile.name || "Trackly User"}</h2>
            <p>{profile.email}</p>
            <span className="profile-member-badge">Trackly Member</span>
          </div>
        </div>

        <div className="profile-overview-grid">
          <div className="profile-overview-card">
            <span>My Groups</span>
            <strong>{groups.length}</strong>
          </div>

          <div className="profile-overview-card">
            <span>My Expenses</span>
            <strong>{expenses.length}</strong>
          </div>

          <div className="profile-overview-card">
            <span>Total Spending</span>
            <strong>{money(totalSpending)}</strong>
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <section className="profile-card">
          <div className="profile-card-header">
            <h2>Personal Information</h2>

            {!isEditing && (
              <button
                type="button"
                className="edit-profile-btn"
                onClick={handleEdit}
              >
                Edit
              </button>
            )}
          </div>

          <form id="profile-edit-form" onSubmit={handleSave}>
            <div className="profile-field">
              <label htmlFor="profile-name">Full Name</label>
              {isEditing ? (
                <input
                  id="profile-name"
                  name="name"
                  type="text"
                  value={formData.name}
                  onChange={handleChange}
                  maxLength={150}
                  required
                />
              ) : (
                <p className="profile-value">
                  {profile.name || "Not set"}
                </p>
              )}
            </div>

            <div className="profile-field">
              <label htmlFor="profile-email">Email Address</label>
              {isEditing ? (
                <input
                  id="profile-email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  maxLength={254}
                  required
                />
              ) : (
                <p className="profile-value">
                  {profile.email || "Not set"}
                </p>
              )}
            </div>

            <div className="profile-field">
              <label htmlFor="profile-phone">Phone Number</label>
              {isEditing ? (
                <input
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  maxLength={20}
                  placeholder="Enter your phone number"
                />
              ) : (
                <p className="profile-value">
                  {profile.phone || "Not set"}
                </p>
              )}
            </div>

            <div className="profile-field">
              <label htmlFor="profile-location">Location</label>
              {isEditing ? (
                <input
                  id="profile-location"
                  name="location"
                  type="text"
                  value={formData.location}
                  onChange={handleChange}
                  maxLength={150}
                  placeholder="Enter your location"
                />
              ) : (
                <p className="profile-value">
                  {profile.location || "Not set"}
                </p>
              )}
            </div>

            <div className="profile-field">
              <label htmlFor="profile-bio">Bio</label>
              {isEditing ? (
                <textarea
                  id="profile-bio"
                  name="bio"
                  value={formData.bio}
                  onChange={handleChange}
                  maxLength={250}
                  rows={4}
                  placeholder="Tell us about yourself"
                />
              ) : (
                <p className="profile-value">
                  {profile.bio || "Not set"}
                </p>
              )}
            </div>

            {isEditing && (
              <div className="profile-actions profile-form-actions">
                <button
                  type="button"
                  className="edit-profile-btn"
                  onClick={handleCancel}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="edit-profile-btn"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            )}
          </form>
        </section>

        <section className="profile-card">
          <h2>Account Overview</h2>

          <div className="profile-overview-list">
            <div className="profile-field">
              <label>Account Status</label>
              <p className="profile-value">Active</p>
            </div>

            <div className="profile-field">
              <label>Membership</label>
              <p className="profile-value">Trackly Member</p>
            </div>

            <div className="profile-field">
              <label>Groups Joined</label>
              <p className="profile-value">{groups.length}</p>
            </div>

            <div className="profile-field">
              <label>Expenses Recorded</label>
              <p className="profile-value">{expenses.length}</p>
            </div>
          </div>
        </section>
      </div>

      <section className="profile-card profile-groups-card">
        <h2>My Groups</h2>

        {groups.length === 0 ? (
          <p>You haven't joined any groups yet.</p>
        ) : (
          <div className="group-membership">
            {groups.map((group) => (
              <div
                className="profile-group-item"
                key={group.id ?? group.code ?? group.name}
              >
                <div>
                  <h3>{group.name || "Unnamed Group"}</h3>
                  {group.description && <p>{group.description}</p>}
                </div>

                <div className="profile-group-budget">
                  <span>Budget</span>
                  <strong>{money(group.budget)}</strong>
                </div>

                {group.id && (
                  <button
                    type="button"
                    className="edit-profile-btn"
                    onClick={() => navigate(`/groups/${group.id}`)}
                  >
                    View Group
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default Profile;