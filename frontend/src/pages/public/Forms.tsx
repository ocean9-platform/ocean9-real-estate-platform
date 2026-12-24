import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useUi } from "../../lib/ui";
import { Field } from "../../components/common";
import { cap, label, money, rupees, TYPE_ICON } from "../../lib/format";

const TYPES = ["plot", "house", "flat", "farm_land"];
const WHO = [["owner", "Owner"], ["broker", "Broker"], ["builder", "Builder"], ["gpa_holder", "GPA holder"]];
const STEPS = ["Basics", "Details", "Review"];
const NEXT = [
  ["📞", "We call you", "Our team confirms the details and collects documents."],
  ["🔍", "We verify it", "Site visit, legal check and photos by our own team."],
  ["✅", "It goes live", "Approved listings appear with the Verified badge."],
];

/** Right-hand panel: what happens after submitting, and why it is free of hassle. */
function PostSide() {
  return (
    <aside className="post-side">
      <h3>What happens next</h3>
      <ol className="post-next">
        {NEXT.map(([icon, title, text]) => (
          <li key={title}><span className="ico" aria-hidden>{icon}</span><div><b>{title}</b><p>{text}</p></div></li>
        ))}
      </ol>
      <div className="post-trust">
        <span>⏱ Takes about 2 minutes</span>
        <span>🛡 Every listing is field-checked and legally vetted</span>
        <span>📋 Track the status any time in your account</span>
      </div>
    </aside>
  );
}

/** "Post your property" - 3 steps (PR-1). */
export function PostProperty() {
  const { user } = useAuth();
  const { meta, toast } = useUi();
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ iAm: "owner", propertyType: "plot", purpose: "sale", localityId: "", areaSqft: "", widthFt: "", lengthFt: "", price: "", address: "", description: "" });
  const [done, setDone] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  // Width x length fills in the area automatically (the seller can still change it)
  const setSize = (k: "widthFt" | "lengthFt", v: string) =>
    setF((s) => {
      const n = { ...s, [k]: v };
      const w = Number(n.widthFt), l = Number(n.lengthFt);
      return w > 0 && l > 0 ? { ...n, areaSqft: String(Math.round(w * l)) } : n;
    });

  if (!user) {
    return (
      <div className="post-page">
        <div className="post-wrap">
          <section className="card post-main">
            <h1 className="post-title">Sell or rent your property</h1>
            <p className="muted">List with Ocean@9 and reach buyers who trust verified listings. Sign in with your mobile number first. It takes less than a minute.</p>
            <div className="stack" style={{ marginTop: 18 }}>
              <Link className="btn accent block" to="/signup" state={{ from: "/post" }}>Create an account</Link>
              <Link className="btn ghost block" to="/login" state={{ from: "/post" }}>I already have an account</Link>
            </div>
          </section>
          <PostSide />
        </div>
      </div>
    );
  }

  const next = () => {
    const e: Record<string, string> = {};
    if (step === 1 && !f.localityId) e.localityId = "Choose a locality";
    if (step === 2) {
      if (!f.areaSqft || Number(f.areaSqft) <= 0) e.areaSqft = "Enter the area";
      if (!f.price || Number(f.price) <= 0) e.price = "Enter your expected price";
    }
    setErrs(e);
    if (!Object.keys(e).length) setStep(step + 1);
  };

  async function submit() {
    setBusy(true);
    try {
      const r = await api.post("/api/account/properties", {
        iAm: f.iAm, propertyType: f.propertyType, purpose: f.purpose, localityId: Number(f.localityId),
        areaSqft: Number(f.areaSqft), price: Number(f.price), ...(f.address ? { address: f.address } : {}), ...(f.description ? { description: f.description } : {}),
        ...(Number(f.widthFt) > 0 && Number(f.lengthFt) > 0 ? { widthFt: Number(f.widthFt), lengthFt: Number(f.lengthFt) } : {}),
      });
      setDone(r.propertyId);
    } catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="post-page">
        <div className="post-wrap single">
          <section className="card post-main center">
            <div className="post-success" aria-hidden>✓</div>
            <h1 className="post-title">Thank you! We’ve received your property.</h1>
            <p className="muted">Reference #{done}. Here is what happens now.</p>
            <ol className="post-next left">
              {NEXT.map(([icon, title, text]) => (
                <li key={title}><span className="ico" aria-hidden>{icon}</span><div><b>{title}</b><p>{text}</p></div></li>
              ))}
            </ol>
            <button className="btn accent block" onClick={() => nav("/account")}>Track my property</button>
            <Link to="/" className="btn ghost block" style={{ marginTop: 10 }}>Back to home</Link>
          </section>
        </div>
      </div>
    );
  }

  const localityName = meta?.localities?.find((l) => l.id === Number(f.localityId))?.name;
  const areaN = Number(f.areaSqft);
  const priceN = Number(f.price);
  const perSqft = areaN > 0 && priceN > 0 ? Math.round(priceN / areaN) : null;
  const goStep = (n: number) => { setErrs({}); setStep(n); };

  return (
    <div className="post-page">
      <div className="post-wrap">
        <section className="card post-main">
          <Link to="/" className="small">← Back</Link>
          <h1 className="post-title">Sell or rent your property</h1>
          <p className="muted post-sub">Tell us a few basics. Our team does the rest: calls, site visit, legal check and photos.</p>

          <ol className="post-steps" aria-label="Progress">
            {STEPS.map((s, i) => {
              const n = i + 1;
              const state = n < step ? "done" : n === step ? "on" : "";
              return (
                <li key={s} className={state} aria-current={n === step ? "step" : undefined}>
                  <button type="button" className="dot" disabled={n >= step} onClick={() => goStep(n)} aria-label={`Go to step ${n}: ${s}`}>{n < step ? "✓" : n}</button>
                  <span>{s}</span>
                </li>
              );
            })}
          </ol>

          {step === 1 && (
            <div className="stack post-body">
              <div>
                <span className="label">I want to</span>
                <div className="post-choice two">
                  {[["sale", "💰", "Sell"], ["rent", "🔑", "Rent out"]].map(([v, icon, l]) => (
                    <button type="button" key={v} className={f.purpose === v ? "on" : ""} aria-pressed={f.purpose === v} onClick={() => set("purpose", v)}>
                      <span className="ico" aria-hidden>{icon}</span>{l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="label">Property type</span>
                <div className="post-choice four">
                  {TYPES.map((t) => (
                    <button type="button" key={t} className={f.propertyType === t ? "on" : ""} aria-pressed={f.propertyType === t} onClick={() => set("propertyType", t)}>
                      <span className="ico" aria-hidden>{TYPE_ICON[t]}</span>{cap(t)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="label">I am the</span>
                <div className="seg">{WHO.map(([v, l]) => <button type="button" key={v} className={f.iAm === v ? "on" : ""} aria-pressed={f.iAm === v} onClick={() => set("iAm", v)}>{l}</button>)}</div>
              </div>
              <Field label="Locality" error={errs.localityId}>
                <select className="input" value={f.localityId} onChange={(e) => set("localityId", e.target.value)}>
                  <option value="">Choose locality in Mysore</option>
                  {meta?.localities?.filter((l) => l.cityId === 1).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="stack post-body">
              {(f.propertyType === "plot" || f.propertyType === "house") && (
                <div className="post-two">
                  <Field label="Width (ft), optional"><input className="input" inputMode="decimal" value={f.widthFt} onChange={(e) => setSize("widthFt", e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 30" /></Field>
                  <Field label="Length (ft), optional"><input className="input" inputMode="decimal" value={f.lengthFt} onChange={(e) => setSize("lengthFt", e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 40" /></Field>
                </div>
              )}
              <div className="post-two">
                <Field label="Area (sq ft)" error={errs.areaSqft}>
                  <input className="input" inputMode="numeric" value={f.areaSqft} onChange={(e) => set("areaSqft", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 1200" autoFocus />
                </Field>
                <Field label={f.purpose === "rent" ? "Expected monthly rent (₹)" : "Expected price (₹)"} error={errs.price}>
                  <input className="input" inputMode="numeric" value={f.price} onChange={(e) => set("price", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 5400000" />
                </Field>
              </div>
              {(priceN > 0 || areaN > 0) && (
                <div className="post-hint" aria-live="polite">
                  {priceN > 0 && <span>Price: <b>{money(priceN)}</b></span>}
                  {areaN > 0 && <span>Area: <b>{areaN.toLocaleString("en-IN")} sq ft</b></span>}
                  {perSqft && f.purpose === "sale" && <span>About <b>₹{perSqft.toLocaleString("en-IN")}</b> per sq ft</span>}
                </div>
              )}
              <Field label="Address or landmark (optional)"><input className="input" value={f.address} onChange={(e) => set("address", e.target.value)} placeholder="Street, layout name or a nearby landmark" /></Field>
              <Field label="Anything else we should know? (optional)">
                <textarea className="input" maxLength={1000} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Khata type, facing, road width, why you are selling…" />
              </Field>
            </div>
          )}

          {step === 3 && (
            <div className="stack post-body">
              <p className="muted" style={{ margin: 0 }}>Please check everything. You can change any section before you submit.</p>
              <div className="post-review">
                <div className="post-rv-head"><b>Basics</b><button type="button" className="link" onClick={() => goStep(1)}>Edit</button></div>
                <div className="kv">
                  <div><span>I want to</span><b>{f.purpose === "sale" ? "Sell" : "Rent out"}</b></div>
                  <div><span>Type</span><b>{TYPE_ICON[f.propertyType]} {cap(f.propertyType)}</b></div>
                  <div><span>I am the</span><b>{cap(f.iAm)}</b></div>
                  <div><span>Locality</span><b>{localityName}</b></div>
                </div>
              </div>
              <div className="post-review">
                <div className="post-rv-head"><b>Details</b><button type="button" className="link" onClick={() => goStep(2)}>Edit</button></div>
                <div className="kv">
                  <div><span>Area</span><b>{areaN.toLocaleString("en-IN")} sq ft{Number(f.widthFt) > 0 && Number(f.lengthFt) > 0 && ` (${f.widthFt} x ${f.lengthFt} ft)`}</b></div>
                  <div><span>{f.purpose === "rent" ? "Monthly rent" : "Price"}</span><b>{rupees(priceN)} <small className="muted">({money(priceN)})</small></b></div>
                  {f.address && <div className="wide"><span>Address</span><b>{f.address}</b></div>}
                  {f.description && <div className="wide"><span>Notes</span><b style={{ fontWeight: 500 }}>{f.description}</b></div>}
                </div>
              </div>
              <p className="small muted" style={{ margin: 0 }}>By submitting you agree that our team may contact you about this property. See our <Link to="/legal/terms">Terms</Link> and <Link to="/legal/privacy">Privacy Policy</Link>.</p>
            </div>
          )}

          <div className="post-actions">
            {step > 1 && <button className="btn ghost" onClick={() => goStep(step - 1)}>Back</button>}
            <div className="grow" />
            {step < 3 ? <button className="btn" onClick={next}>Continue →</button> : <button className="btn accent" disabled={busy} onClick={submit}>{busy ? "Submitting…" : "Submit property"}</button>}
          </div>
        </section>
        <PostSide />
      </div>
    </div>
  );
}

/** "Tell us what you want" (SD-5). */
export function Requirement() {
  const { user } = useAuth();
  const { meta, toast } = useUi();
  const [f, setF] = useState({ propertyType: "plot", purpose: "sale", locality: "", budgetMax: "", areaMin: "", notes: "" });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));

  if (!user) {
    return (
      <div className="auth"><div className="card"><h2>Tell us what you want</h2><p className="muted">Sign in so our team can reach you with matching verified listings.</p>
        <Link className="btn block" to="/login" state={{ from: "/requirement" }}>Sign in with mobile</Link></div></div>
    );
  }
  if (sent) {
    return <div className="auth"><div className="card center"><div style={{ fontSize: "3rem" }}>🎯</div><h2>Requirement received</h2><p className="muted">Our team will call you with verified options that match.</p><Link className="btn block" to="/search">Browse listings meanwhile</Link></div></div>;
  }

  async function submit() {
    setBusy(true);
    try {
      await api.post("/api/account/requirements", {
        propertyType: f.propertyType, purpose: f.purpose, ...(f.locality ? { locality: f.locality } : {}),
        ...(f.budgetMax ? { budgetMax: Number(f.budgetMax) } : {}), ...(f.areaMin ? { areaMin: Number(f.areaMin) } : {}), ...(f.notes ? { notes: f.notes } : {}),
      });
      setSent(true);
    } catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <div className="card">
        <h2>Tell us what you want</h2>
        <p className="muted">Can’t find it? We’ll search our verified inventory and call you.</p>
        <div className="stack">
          <div><span className="label">Property type</span><div className="seg">{TYPES.map((t) => <button key={t} className={f.propertyType === t ? "on" : ""} onClick={() => set("propertyType", t)} style={{ textTransform: "capitalize" }}>{label(t)}</button>)}</div></div>
          <Field label="Preferred locality"><input className="input" list="locs" value={f.locality} onChange={(e) => set("locality", e.target.value)} /><datalist id="locs">{meta?.localities?.map((l) => <option key={l.id} value={l.name} />)}</datalist></Field>
          <div className="form-grid">
            <Field label="Max budget (₹)"><input className="input" inputMode="numeric" value={f.budgetMax} onChange={(e) => set("budgetMax", e.target.value.replace(/\D/g, ""))} /></Field>
            <Field label="Min size (sq ft)"><input className="input" inputMode="numeric" value={f.areaMin} onChange={(e) => set("areaMin", e.target.value.replace(/\D/g, ""))} /></Field>
          </div>
          <Field label="Notes"><textarea className="input" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Facing, khata, near school…" /></Field>
          <button className="btn accent block" disabled={busy} onClick={submit}>{busy ? "Sending…" : "Add requirement"}</button>
        </div>
      </div>
    </div>
  );
}
