
import React from "react";
import { useNavigate } from "react-router-dom";
import "./PublicLanding.css";

function PublicLanding() {
  const navigate = useNavigate();

  const features = [
    {
      icon: "bi-receipt",
      title: "Expense Tracking",
      description:
        "Record and organize your daily expenses in one place.",
    },
    {
      icon: "bi-people",
      title: "Group Expenses",
      description:
        "Share expenses with friends and easily manage group spending.",
    },
    {
      icon: "bi-wallet2",
      title: "Budget Management",
      description:
        "Set budgets, monitor spending and stay within your limits.",
    },
    {
      icon: "bi-bar-chart-line",
      title: "Reports & Insights",
      description:
        "Understand your spending through clear reports and charts.",
    },
  ];

  return (
    <div className="public-landing">
      <section className="public-hero">
        <div className="public-hero-content">
          <span className="public-eyebrow">
            YOUR MONEY, YOUR CONTROL
          </span>

          <h1>
            Manage Your Money.
            <br />
            <span>Make Every Rupee Count.</span>
          </h1>

          <p>
            Trackly helps you manage personal expenses,
            share group spending, monitor budgets and
            understand your financial habits — all in one place.
          </p>

          <div className="public-hero-actions">
            <button
              className="public-primary-btn"
              onClick={() => navigate("/register")}
            >
              Get Started
              <i className="bi bi-arrow-right"></i>
            </button>

            <button
              className="public-secondary-btn"
              onClick={() => navigate("/login")}
            >
              Login
            </button>
          </div>

          <div className="public-trust-text">
            <i className="bi bi-shield-check"></i>
            Simple expense management for everyone
          </div>
        </div>

        <div className="public-visual">
          <div className="public-visual-card">
            <div className="public-visual-heading">
              <div>
                <small>TRACKLY OVERVIEW</small>
                <h3>Take control of your expenses</h3>
              </div>

              <i className="bi bi-wallet2"></i>
            </div>

            <div className="public-visual-stats">
              <div>
                <i className="bi bi-receipt"></i>
                <span>Expenses</span>
              </div>

              <div>
                <i className="bi bi-people"></i>
                <span>Groups</span>
              </div>

              <div>
                <i className="bi bi-piggy-bank"></i>
                <span>Budgets</span>
              </div>

              <div>
                <i className="bi bi-graph-up-arrow"></i>
                <span>Reports</span>
              </div>
            </div>

            <div className="public-visual-message">
              <i className="bi bi-check-circle-fill"></i>
              Your finances, organized in one place.
            </div>
          </div>
        </div>
      </section>

      <section className="public-features">
        <div className="public-section-heading">
          <span>WHAT TRACKLY OFFERS</span>
          <h2>Everything you need to manage expenses</h2>
          <p>
            One application to simplify your personal
            and shared financial activities.
          </p>
        </div>

        <div className="public-feature-grid">
          {features.map((feature) => (
            <div className="public-feature-card" key={feature.title}>
              <div className="public-feature-icon">
                <i className={`bi ${feature.icon}`}></i>
              </div>

              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="public-bottom-cta">
        <h2>Ready to manage your expenses smarter?</h2>
        <p>Create your Trackly account and get started.</p>

        <button
          className="public-primary-btn"
          onClick={() => navigate("/register")}
        >
          Create Account
          <i className="bi bi-arrow-right"></i>
        </button>
      </section>
    </div>
  );
}

export default PublicLanding;
