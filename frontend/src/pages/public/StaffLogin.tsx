import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Field } from "../../components/common";
import type { User } from "../../lib/types";

/** Staff sign-in (AC-2): email + password. */
export default function StaffLogin() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const r = await api.post<{ token: string; user: User }>("/api/auth/login", { email, password });
      login(r.token, r.user);
      nav(loc.state?.from ?? "/console", { replace: true });
    } catch (ex) { setErr((ex as ApiError).message); } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <div className="logo" style={{ marginBottom: 14 }}><img src="/icon.svg" alt="" /> Ocean@9 Console</div>
        <h2>Staff sign in</h2>
        <div className="stack">
          <Field label="Work email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></Field>
          <Field label="Password" error={err}><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
          <button className="btn block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="small muted center" style={{ margin: 0 }}>Customer? <Link to="/login">Sign in with your mobile</Link></p>
          {!import.meta.env.PROD && (
            <div className="small muted card pad" style={{ background: "var(--brand-light)" }}>
              <b>Demo accounts</b> (password <code>Ocean@9demo</code>)<br />
              admin@ · manager@ · crm@ · agent@ · legal@ · media@ <code>ocean9.in</code>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
