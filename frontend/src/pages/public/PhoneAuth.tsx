import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useUi } from "../../lib/ui";
import { Field } from "../../components/common";
import type { User } from "../../lib/types";
import { isInternal } from "../../lib/types";

const ROLES: [string, string, string, string][] = [
  ["buyer", "Buy a property", "Find verified plots and homes", "🏡"],
  ["seller", "Sell or rent", "List with our verification", "🏷️"],
  ["broker", "I'm a broker", "Work with our listings", "🤝"],
  ["developer", "I'm a builder", "Add layouts and projects", "🏗️"],
];

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const indianPhoneRegex = /^[6-9]\d{9}$/;

/** Phone + OTP flow. `signup` adds name, email, role and consent (AC-1). */
export default function PhoneAuth({ signup }: { signup?: boolean }) {
  const { login } = useAuth();
  const { toast } = useUi();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("buyer");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  // Field-specific validation error states
  const [nameErr, setNameErr] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [phoneErr, setPhoneErr] = useState("");
  const [consentErr, setConsentErr] = useState("");
  const [otpErr, setOtpErr] = useState("");
  const [formErr, setFormErr] = useState("");

  // Real-time validation handlers
  function handleNameChange(val: string) {
    setName(val);
    if (!val.trim()) {
      setNameErr("Full name is required");
    } else if (val.trim().length < 2) {
      setNameErr("Full name must be at least 2 characters");
    } else {
      setNameErr("");
    }
  }

  function handleEmailChange(val: string) {
    setEmail(val);
    if (val.trim() && !emailRegex.test(val.trim())) {
      setEmailErr("Enter a valid email address (e.g. name@example.com)");
    } else {
      setEmailErr("");
    }
  }

  function handlePhoneChange(val: string) {
    const clean = val.replace(/\D/g, "").slice(0, 10);
    setPhone(clean);
    if (!clean) {
      setPhoneErr("Mobile number is required");
    } else if (clean.length > 0 && !/^[6-9]/.test(clean)) {
      setPhoneErr("Indian mobile numbers must start with 6, 7, 8, or 9");
    } else if (clean.length > 0 && clean.length < 10) {
      setPhoneErr("Enter all 10 digits");
    } else if (clean.length === 10 && !indianPhoneRegex.test(clean)) {
      setPhoneErr("Enter a valid 10-digit mobile number");
    } else {
      setPhoneErr("");
    }
  }

  function handleOtpChange(val: string) {
    const clean = val.replace(/\D/g, "").slice(0, 6);
    setCode(clean);
    if (!clean) {
      setOtpErr("OTP is required");
    } else if (clean.length < 6) {
      setOtpErr("Enter all 6 digits of the OTP");
    } else {
      setOtpErr("");
    }
  }

  async function send() {
    setFormErr("");
    let hasError = false;

    if (signup) {
      if (!name.trim()) {
        setNameErr("Full name is required");
        hasError = true;
      } else if (name.trim().length < 2) {
        setNameErr("Full name must be at least 2 characters");
        hasError = true;
      }

      if (email.trim() && !emailRegex.test(email.trim())) {
        setEmailErr("Enter a valid email address (e.g. name@example.com)");
        hasError = true;
      }

      if (!consent) {
        setConsentErr("You must accept the Terms and Privacy Policy to create an account");
        hasError = true;
      } else {
        setConsentErr("");
      }
    }

    if (!phone) {
      setPhoneErr("Mobile number is required");
      hasError = true;
    } else if (!indianPhoneRegex.test(phone)) {
      setPhoneErr("Enter a valid 10-digit Indian mobile number");
      hasError = true;
    }

    if (hasError) return;

    setBusy(true);
    try {
      const r = await api.post("/api/auth/otp/request", { phone });
      setDevCode(r.devCode ?? null);
      setStep("otp");
    } catch (e) {
      const ae = e as ApiError;
      setPhoneErr(ae.fields?.[0]?.message ?? ae.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setFormErr("");
    setOtpErr("");

    if (!code || code.length !== 6) {
      setOtpErr("Enter the complete 6-digit OTP");
      return;
    }

    setBusy(true);
    try {
      const r = await api.post<{ token: string; user: User }>("/api/auth/otp/verify", {
        phone,
        code,
        ...(signup ? { name: name.trim(), email: email.trim() || undefined, role, consent } : {}),
      });
      login(r.token, r.user);
      toast(`Welcome, ${r.user.name.split(" ")[0]}!`, "ok");
      nav(loc.state?.from ?? (isInternal(r.user.role) ? "/console" : "/"), { replace: true });
    } catch (e) {
      const ae = e as ApiError;
      if (ae.status === 404) {
        setFormErr("No account found for this number. Please create an account first.");
      } else {
        setOtpErr(ae.message || "Incorrect or expired code");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="card">
        <div className="auth-head">
          <div className="logo"><img src="/icon.svg" alt="Ocean@9" /> Ocean@9</div>
          <div className="step-pill">
            {step === "phone" ? (signup ? "Step 1 of 2: Create Account" : "Sign In to Ocean@9") : "Step 2 of 2: Verify Mobile OTP"}
          </div>
          <h2>{step === "phone" ? (signup ? "Create your account" : "Welcome back.") : "Enter Verification Code"}</h2>
          <p className="muted small">
            {step === "phone"
              ? (signup ? "Sign up to access verified property listings, legal opinions, and direct deals." : "Sign in to access your shortlist, enquiries, and unlocked vaults.")
              : `We sent a 6-digit verification code to +91 ${phone}.`}
          </p>
        </div>

        {formErr && <div className="badge bad" style={{ display: "block", textAlign: "center", marginBottom: 14, padding: "8px 12px" }}>{formErr}</div>}

        {step === "phone" ? (
          <div className="stack">
            {signup && (
              <>
                <div className="field">
                  <label>I want to <span className="req">*</span></label>
                  <div className="role-cards">
                    {ROLES.map(([v, t, d, icon]) => (
                      <button key={v} type="button" className={`role-card ${role === v ? "on" : ""}`} onClick={() => setRole(v)}>
                        <span className="rc-icon">{icon}</span>
                        <b>{t}</b>
                        <span className="muted">{d}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Field label={<>Full name <span className="req">*</span></>} error={nameErr}>
                  <input
                    className="input"
                    placeholder="Enter your full name"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    onBlur={() => !name.trim() && setNameErr("Full name is required")}
                    autoComplete="name"
                  />
                </Field>

                <Field label={<>Email address <span className="muted small" style={{ fontWeight: 400 }}>(optional)</span></>} error={emailErr}>
                  <input
                    className="input"
                    type="email"
                    placeholder="name@example.com (for verification updates)"
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    autoComplete="email"
                  />
                </Field>
              </>
            )}

            <Field label={<>Mobile number <span className="req">*</span></>} error={phoneErr}>
              <div className="row">
                <span className="input" style={{ width: 72, display: "grid", placeItems: "center", fontWeight: 700, color: "var(--brand-dark)" }}>+91</span>
                <input
                  className="input"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="98450 00001"
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  onBlur={() => !phone && setPhoneErr("Mobile number is required")}
                  autoComplete="tel-national"
                  onKeyDown={(e) => e.key === "Enter" && send()}
                />
              </div>
            </Field>

            {signup && (
              <div className="field" style={{ gap: 4 }}>
                <label className="small row" style={{ alignItems: "flex-start", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      if (e.target.checked) setConsentErr("");
                    }}
                    style={{ marginTop: 4, cursor: "pointer" }}
                  />
                  <span>
                    I agree to the <Link to="/legal/terms" target="_blank">Terms</Link> and <Link to="/legal/privacy" target="_blank">Privacy Policy</Link>, and to receive deal notifications. <span className="req">*</span>
                  </span>
                </label>
                {consentErr && <span className="field-err-msg">{consentErr}</span>}
              </div>
            )}

            <button
              className="btn block accent"
              style={{ marginTop: 6 }}
              disabled={busy}
              onClick={send}
            >
              {busy ? "Sending OTP…" : "Send Verification Code →"}
            </button>

            <p className="center small muted" style={{ margin: "4px 0 0" }}>
              {signup ? (
                <>Already have an account? <Link to="/login" style={{ fontWeight: 700 }}>Sign in</Link></>
              ) : (
                <>New to Ocean@9? <Link to="/signup" style={{ fontWeight: 700 }}>Create an account</Link></>
              )}
            </p>
          </div>
        ) : (
          <div className="stack">
            <div className="auth-notice">
              <span>📱</span>
              <div className="grow">
                OTP sent to <b>+91 {phone}</b>
              </div>
              <button
                className="btn ghost sm"
                style={{ padding: "3px 10px", minHeight: 28 }}
                onClick={() => {
                  setStep("phone");
                  setCode("");
                  setOtpErr("");
                  setFormErr("");
                }}
              >
                Edit
              </button>
            </div>

            {devCode && (
              <div className="badge warn" style={{ textAlign: "center", display: "block", padding: "8px 12px", borderRadius: 12 }}>
                Development Mode OTP: <b style={{ fontSize: "1.1rem", letterSpacing: "0.2em", marginLeft: 6 }}>{devCode}</b>
              </div>
            )}

            <Field label={<>6-Digit Verification Code <span className="req">*</span></>} error={otpErr}>
              <input
                className="input otp-input"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                placeholder="••••••"
                value={code}
                onChange={(e) => handleOtpChange(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && code.length === 6 && verify()}
                autoComplete="one-time-code"
              />
            </Field>

            <button
              className="btn block"
              disabled={busy || code.length !== 6}
              onClick={verify}
            >
              {busy ? "Verifying…" : (signup ? "Complete Registration & Sign In" : "Sign In →")}
            </button>

            <button
              className="btn ghost block"
              disabled={busy}
              onClick={send}
            >
              Resend verification code
            </button>
          </div>
        )}

        <p className="small muted center" style={{ marginTop: 22, marginBottom: 0, fontSize: "0.8rem" }}>
          🛡️ 100% Verified Listings · ⚖️ Legal Mother Deed Audit · 🤝 Direct Owner Deals
        </p>
      </div>
    </div>
  );
}
