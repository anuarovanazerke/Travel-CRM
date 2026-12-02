import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icons";
import { useAuth } from "../services/AuthContext";
import { api } from "../services/api";
import { agentDisplayName } from "../utils/agentIdentity";
import { useEffect, useState } from "react";
import { useText } from "../i18n";
import { LanguageSwitcher } from "../components/LanguageSwitcher";

export function AppShell() {
  const tx = useText();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    Promise.all([api.interactions({ bucket: "overdue" }), api.interactions({ bucket: "today" })])
      .then(([overdue, today]) => setDueCount(overdue.count + today.count)).catch(() => setDueCount(0));
  }, []);

  async function onSignOut() {
    try { await signOut(); } finally { navigate("/login", { replace: true }); }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink to="/dashboard" className="brand" aria-label={tx("nav.home")}>
          <span className="brand-mark"><Icon name="plane" size={20} /></span>
          <span>TravelCRM</span>
        </NavLink>
        <nav className="main-nav" aria-label={tx("nav.main")}>
          <NavLink to="/dashboard" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}><Icon name="dashboard" />{tx(user?.role === "agent" ? "nav.myDay" : "nav.dashboard")}</NavLink>
          <NavLink to="/clients" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}><Icon name="users" />{tx("nav.clients")}</NavLink>
          <NavLink to="/bookings" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}><Icon name="bookings" />{tx("nav.bookings")}</NavLink>
          <NavLink to="/tours" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{tx("nav.tours")}</NavLink>
          <NavLink to="/followups" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{tx("nav.followups")}{dueCount > 0 && <span className="nav-count" aria-label={tx("nav.dueFollowups", { count: dueCount })}>{dueCount}</span>}</NavLink>
          {(user?.role === "manager" || user?.role === "admin" || user?.is_staff) && <NavLink to="/team" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{tx("nav.team")}</NavLink>}
        </nav>
        <div className="account-area">
          <LanguageSwitcher />
          <span className="account-name">{agentDisplayName(user?.agent?.full_name) === "Unassigned" ? user?.username : agentDisplayName(user?.agent?.full_name)}</span>
          <button className="logout-button" onClick={onSignOut}><Icon name="logout" />{tx("nav.logout")}</button>
        </div>
      </header>
      <main className="main-content"><Outlet /></main>
    </div>
  );
}
