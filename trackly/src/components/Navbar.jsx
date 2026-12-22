
import React from "react";
import { useNavigate } from "react-router-dom";

function Navbar() {
  const navigate = useNavigate();

  let user = null;

  try {
    user = JSON.parse(
      localStorage.getItem("trackly-current-user") || "null"
    );
  } catch {
    user = null;
  }

  const isLoggedIn = Boolean(user?.id);
  const userName = user?.name || "User";

  const handleLogout = () => {
    localStorage.removeItem("trackly-current-user");
    localStorage.removeItem("trackly-token");

    // Notify App.jsx and Dashboard about logout.
    window.dispatchEvent(new Event("trackly-user-changed"));

    navigate("/dashboard", { replace: true });
  };

  const handleLogin = () => {
    navigate("/login");
  };

  const handleNotifications = () => {
    navigate("/notifications");
  };

  return (
    <header className="topbar trackly-navbar">
      <div className="search-box">
        <i className="bi bi-search"></i>
        <input type="text" placeholder="Search expenses..." />
      </div>

      <div className="topbar-right">
        {isLoggedIn && (
          <>
            <button
              type="button"
              className="notification-btn"
              aria-label="Open notifications"
              title="Notifications"
              onClick={handleNotifications}
            >
              <i className="bi bi-bell"></i>
            </button>

            <div className="user-profile">
              <div className="user-avatar">
                {userName.charAt(0).toUpperCase()}
              </div>

              <div className="user-info">
                <strong>{userName}</strong>
                <small>Trackly User</small>
              </div>
            </div>
          </>
        )}

        {isLoggedIn ? (
          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
            title="Logout"
          >
            <i className="bi bi-box-arrow-right"></i>
            <span>Logout</span>
          </button>
        ) : (
          <button
            type="button"
            className="logout-btn"
            onClick={handleLogin}
            title="Login"
          >
            <i className="bi bi-box-arrow-in-right"></i>
            <span>Login</span>
          </button>
        )}
      </div>
    </header>
  );
}

export default Navbar;
