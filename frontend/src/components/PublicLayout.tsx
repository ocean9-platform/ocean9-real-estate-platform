import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { isInternal } from "../lib/types";

/** Public website shell: top bar, mobile bottom navigation, footer. */
export default function PublicLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    document.body.classList.add("has-bottom-nav");
    return () => document.body.classList.remove("has-bottom-nav");
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  return (
    <>
      <header className="topbar">
        <div className="container inner">
          <Link to="/" className="logo">
            <img src="/icon.svg" alt="Ocean@9" />
            <span>Ocean@9</span>
          </Link>

          <span className="city-pill hide-sm">📍 Mysore</span>

          <nav className="nav" aria-label="Main">
            {[["/search?purpose=sale", "Buy"], ["/search?purpose=rent", "Rent"]].map(([to, text]) => {
              const on = loc.pathname === "/search" && new URLSearchParams(loc.search).get("purpose") === new URLSearchParams(to.split("?")[1]).get("purpose");
              return (
                <Link key={to} to={to} className={on ? "active" : ""}>
                  {text}
                </Link>
              );
            })}
            <NavLink to="/post" className={({ isActive }) => (isActive ? "active" : "")}>
              Sell Property
            </NavLink>
            <NavLink to="/requirement" className={({ isActive }) => (isActive ? "active" : "")}>
              Tell us what you want
            </NavLink>
          </nav>

          <div className="grow" />

          {user ? (
            <div className="row" style={{ gap: 8 }}>
              {isInternal(user.role) && (
                <Link className="btn ghost sm" to="/console">
                  💼 Staff Console
                </Link>
              )}
              <Link className="btn ghost sm user-pill" to="/account" title="Account & Shortlist">
                👤 <span className="hide-sm">{user.name.split(" ")[0]}</span>
              </Link>
              <button
                className="btn ghost sm"
                onClick={() => {
                  logout();
                  nav("/");
                }}
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="row" style={{ gap: 8 }}>
              <Link className="btn ghost sm hide-sm" to="/staff">
                Staff
              </Link>
              <Link className="btn sm accent" to="/login">
                Sign in
              </Link>
            </div>
          )}
        </div>
      </header>

      <main>
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container cols">
          <div>
            <div className="logo" style={{ color: "#fff", marginBottom: 10 }}>
              <img src="/icon.svg" alt="Ocean@9" /> Ocean@9
            </div>
            <p style={{ maxWidth: 380, lineHeight: 1.6, fontSize: "0.92rem", opacity: 0.9 }}>
              Mysore's verified real estate platform. Every plot, house, and apartment is field-surveyed, legally vetted against mother deeds, and management-approved before going live.
            </p>
            <div className="trust-footer-pills">
              <span>✓ On-site Demarcation</span>
              <span>✓ 30-Yr Nil EC Audit</span>
              <span>✓ Escrow Protected</span>
            </div>
          </div>

          <div>
            <b>Explore Verified Land</b>
            <p>
              <Link to="/search?type=plot">Plots & Sites in Mysore</Link>
              <br />
              <Link to="/search?type=house">Independent Houses</Link>
              <br />
              <Link to="/search?type=flat">Apartments & Flats</Link>
              <br />
              <Link to="/search?type=farm_land">Agricultural & Farm Land</Link>
              <br />
              <Link to="/search?type=commercial">Commercial Properties</Link>
            </p>
          </div>

          <div>
            <b>Customer Services</b>
            <p>
              <Link to="/post">Post Your Property Free</Link>
              <br />
              <Link to="/requirement">Tell Us What You Want</Link>
              <br />
              <Link to="/shortlist">My Saved Shortlist</Link>
              <br />
              <Link to="/legal/terms">Terms of Service</Link>
              <br />
              <Link to="/legal/privacy">Privacy & Security Policy</Link>
            </p>
          </div>

          <div>
            <b>Mysore Office</b>
            <p style={{ fontSize: "0.88rem", lineHeight: 1.6 }}>
              📍 Gokulam 3rd Stage, Mysore, Karnataka 570002
              <br />
              📞 <a href="tel:+919845000001">+91 98450 00001</a>
              <br />
              ✉️ <a href="mailto:support@ocean9.in">support@ocean9.in</a>
              <br />
              🕒 Mon – Sat: 9:30 AM – 6:30 PM
            </p>
          </div>
        </div>

        <div className="container" style={{ marginTop: 28, paddingTop: 18, borderTop: "1px solid rgba(255,255,255,0.12)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, fontSize: "0.82rem", opacity: 0.8 }}>
          <div>© {new Date().getFullYear()} Ocean@9 Real Estate Platform. All rights reserved.</div>
          <div>100% Verified Titles · Safe Escrow Mediated Deals</div>
        </div>
      </footer>

      <nav className="bottom-nav" aria-label="Mobile">
        <NavLink to="/" end>
          <span>🏠</span>Home
        </NavLink>
        <NavLink to="/search">
          <span>🔍</span>Search
        </NavLink>
        <NavLink to="/shortlist">
          <span>♥</span>Shortlist
        </NavLink>
        <NavLink to={user ? "/account" : "/login"}>
          <span>👤</span>Account
        </NavLink>
      </nav>
    </>
  );
}
