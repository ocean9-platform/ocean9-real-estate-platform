import { useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { isInternal, type Role } from "../lib/types";

const MENU: { to: string; label: string; icon: string; roles: Role[] }[] = [
  { to: "/console", label: "Dashboard", icon: "📊", roles: ["management", "admin", "crm"] },
  { to: "/console/tasks", label: "My tasks", icon: "✅", roles: ["agent", "legal", "media", "crm", "management", "admin"] },
  { to: "/console/leads", label: "Leads", icon: "📞", roles: ["crm", "admin", "management"] },
  { to: "/console/customers", label: "Customers", icon: "👥", roles: ["crm", "admin", "management"] },
  { to: "/console/properties", label: "Properties", icon: "🏡", roles: ["crm", "agent", "legal", "media", "admin", "management"] },
  { to: "/console/deals", label: "Deals", icon: "🤝", roles: ["crm", "admin", "management"] },
  { to: "/console/admin", label: "Admin", icon: "⚙️", roles: ["admin", "management"] },
];

/** Internal console shell: sidebar on desktop, slide-in menu on phones. Role decides which links appear. */
export default function ConsoleLayout() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  if (loading) return null;
  if (!user || !isInternal(user.role)) return <Navigate to="/staff" state={{ from: loc.pathname }} replace />;
  const items = MENU.filter((m) => m.roles.includes(user.role));

  return (
    <div className="console">
      <div className="console-top">
        <button aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
        <b>Ocean@9 Console</b>
      </div>
      <aside className={`side ${open ? "open" : ""}`} onClick={() => setOpen(false)}>
        <Link to="/" className="logo"><img src="/icon.svg" alt="" /> Ocean@9</Link>
        {items.map((m) => (
          <NavLink key={m.to} to={m.to} end={m.to === "/console"} className="item"><span>{m.icon}</span>{m.label}</NavLink>
        ))}
        <div className="who">
          <b>{user.name}</b><br /><span style={{ textTransform: "capitalize" }}>{user.role}</span>
          <div className="row" style={{ marginTop: 10 }}>
            <Link to="/" className="btn ghost sm" style={{ color: "#cfe2e5", borderColor: "rgba(255,255,255,.25)" }}>Website</Link>
            <button className="btn ghost sm" style={{ color: "#cfe2e5", borderColor: "rgba(255,255,255,.25)" }} onClick={logout}>Sign out</button>
          </div>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}

/** First screen for each role (agents and legal go straight to their tasks). */
export function ConsoleHome({ dashboard }: { dashboard: React.ReactNode }) {
  const { user } = useAuth();
  if (user && ["agent", "legal", "media"].includes(user.role)) return <Navigate to="/console/tasks" replace />;
  return <>{dashboard}</>;
}
