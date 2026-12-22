
import React from "react";
import { NavLink } from "react-router-dom";

function Sidebar({
  isAuthenticated = false,
  onLogin = () => {},
  onLogout = () => {},
}) {
  const menuItems = [
    { name: "Dashboard", path: "/dashboard", icon: "bi-grid" },
    { name: "Expenses", path: "/expenses", icon: "bi-wallet2" },
    { name: "Add Expenses", path: "/add-expense", icon: "bi-plus-circle" },
    { name: "Groups", path: "/groups", icon: "bi-people" },
    { name: "Budget", path: "/budget", icon: "bi-piggy-bank" },
    { name: "Reports", path: "/reports", icon: "bi-bar-chart" },
    { name: "Scan Receipt", path: "/scan-receipt", icon: "bi-receipt" },
    { name: "Settings", path: "/settings", icon: "bi-gear" },
    { name: "Profile", path: "/profile", icon: "bi-person" },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <h2>Trackly</h2>
      </div>

      <nav className="sidebar-menu">
        {menuItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.path}
            className={({ isActive }) =>
              `sidebar-link ${isActive ? "active" : ""}`
            }
          >
            <i className={`bi ${item.icon}`}></i>
            <span>{item.name}</span>
          </NavLink>
        ))}

        {isAuthenticated ? (
          <button
            type="button"
            className="sidebar-link"
            onClick={onLogout}
            style={{
              border: "none",
              background: "none",
              width: "100%",
              textAlign: "left",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            <i className="bi bi-box-arrow-right"></i>
            <span>Logout</span>
          </button>
        ) : (
          <button
            type="button"
            className="sidebar-link"
            onClick={onLogin}
            style={{
              border: "none",
              background: "none",
              width: "100%",
              textAlign: "left",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            <i className="bi bi-box-arrow-in-right"></i>
            <span>Login</span>
          </button>
        )}
      </nav>
    </aside>
  );
}

export default Sidebar;
