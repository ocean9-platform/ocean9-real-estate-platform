import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useAuth } from "../../lib/auth";
import { useUi } from "../../lib/ui";
import type { Listing } from "../../lib/types";
import { ListingCard, SkeletonGrid } from "../../components/common";
import { useShortlist } from "../../lib/useShortlist";
import { TYPE_ICON } from "../../lib/format";

const TYPES: [string, string, string][] = [
  ["plot", "Plots", "Layout-approved sites"],
  ["house", "Houses", "Independent homes"],
  ["flat", "Flats", "Apartments"],
  ["farm_land", "Farm land", "Agricultural land"],
  ["commercial", "Commercial", "Shops and offices"],
];

const STEPS: [string, string, string][] = [
  ["📍", "Site visit", "Our agent walks the land and checks it matches the papers."],
  ["⚖️", "Legal opinion", "Our lawyers trace ownership and write a clear legal opinion."],
  ["✅", "Management approval", "Only after a senior sign-off does a property go live."],
];

const FAQ: [string, string][] = [
  ["What does “Verified” mean?", "Every live property has had a site visit, a legal ownership check and a management approval. You can see each step on the property page."],
  ["Is it free to browse and to post a property?", "Yes. Browsing, shortlisting and posting a property are free."],
  ["What is the token advance?", "A refundable amount that confirms you are a serious buyer. It unlocks the title documents and the legal opinion for that property. Our team explains the terms before you pay anything."],
  ["How do I get help choosing?", "Tap “Tell us what you want”. Our team will call you and shortlist matching verified properties."],
];

export default function Home() {
  const nav = useNavigate();
  const { meta } = useUi();
  const { user } = useAuth();
  const [purpose, setPurpose] = useState("sale");
  const [type, setType] = useState("plot");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(0);
  const { data, loading } = useLoad(() => api.get<{ items: Listing[] }>("/api/public/properties?pageSize=6"), []);
  const stats = useLoad(() => api.get<{ plotsVerified: number; byCity: { city: string; live: number }[] }>("/api/public/stats"), []);
  const sl = useShortlist();

  const mysore = meta?.cities?.find((c) => c.name === "Mysore");
  const places = meta?.localities?.filter((l) => l.cityId === mysore?.id) ?? [];
  const live = stats.data?.byCity?.reduce((s, c) => s + c.live, 0);

  const go = () => nav(`/search?${new URLSearchParams({ purpose, type, ...(q ? { q } : {}) })}`);

  return (
    <>
      <section className="hero">
        <div className="container hero-in">
          <span className="chip glass">📍 Mysore · Verified properties only</span>
          <h1>Buy land you can <em>trust.</em></h1>
          <p className="lead">Every property is checked on site, in the law books and by our team before you ever see it.</p>

          <div className="searchbox">
            <div className="tabs" role="tablist">
              {[["sale", "Buy"], ["rent", "Rent"]].map(([v, l]) => (
                <button key={v} className={purpose === v ? "on" : ""} onClick={() => setPurpose(v)} role="tab" aria-selected={purpose === v}>{l}</button>
              ))}
              <Link to="/post" style={{ marginLeft: "auto", alignSelf: "center", fontWeight: 600 }}>Sell →</Link>
            </div>
            <div className="seg" style={{ marginBottom: 12 }}>
              {[["plot", "Plots"], ["flat", "Flats"], ["house", "Houses"], ["farm_land", "Farm land"]].map(([v, l]) => (
                <button key={v} className={type === v ? "on" : ""} onClick={() => setType(v)}>{TYPE_ICON[v]} {l}</button>
              ))}
            </div>
            <div className="searchrow">
              <input className="input" placeholder="Search locality, e.g. Vijayanagar" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} list="localities" aria-label="Search locality" />
              <datalist id="localities">{meta?.localities?.map((l) => <option key={l.id} value={l.name} />)}</datalist>
              <button className="btn accent" onClick={go}>Search verified {type === "farm_land" ? "farms" : type + "s"}</button>
            </div>
            <p className="small muted" style={{ margin: "12px 2px 0" }}>
              Can’t find it? <Link to="/requirement">Tell us what you want →</Link>
            </p>
          </div>

          <div className="trust-row">
            <span>✔ Site-visited</span><span>✔ Legally vetted</span><span>✔ Management approved</span>
          </div>
        </div>
      </section>

      <section className="section tight" style={{ marginTop: -34, position: "relative" }}>
        <div className="container">
          <div className="statbar card">
            <div><b>{live ?? "–"}</b><span>Live verified listings</span></div>
            <div><b>{stats.data?.plotsVerified ?? "–"}</b><span>Plots verified</span></div>
            <div><b>3</b><span>Checks on every property</span></div>
            <div><b>0</b><span>Unverified listings</span></div>
          </div>
        </div>
      </section>

      <section className="section tight">
        <div className="container">
          <h2 className="serif">What are you looking for?</h2>
          <div className="type-tiles">
            {TYPES.map(([v, t, d]) => (
              <Link key={v} to={`/search?type=${v}`} className="card tile">
                <span className="ico">{TYPE_ICON[v]}</span>
                <b>{t}</b>
                <small>{d}</small>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 20 }}>
        <div className="container">
          <div className="row between" style={{ marginBottom: 16 }}>
            <div>
              <h2 className="serif" style={{ margin: 0 }}>Fresh verified listings</h2>
              <span className="muted small">Each one passed all three checks</span>
            </div>
            <Link to="/search" className="btn ghost sm">View all →</Link>
          </div>
          {loading ? <SkeletonGrid /> : (
            <div className="grid">
              {data?.items.map((p) => (
                <ListingCard key={p.id} p={p} saved={sl.has(p.id)} onSave={user ? sl.toggle : () => nav("/login")} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section tight how">
        <div className="container">
          <h2 className="serif center">How we make it safe</h2>
          <p className="muted center" style={{ maxWidth: 560, margin: "0 auto 26px" }}>Most land problems are found too late. We find them before you see the listing.</p>
          <div className="checks">
            {STEPS.map(([ico, t, d], i) => (
              <div key={t} className="card check-card">
                <div className="num">{ico}</div>
                <small className="muted">Step {i + 1}</small>
                <h3>{t}</h3>
                <p className="muted" style={{ margin: 0 }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section tight" style={{ background: "#ffffff" }}>
        <div className="container">
          <div className="row between" style={{ marginBottom: 20 }}>
            <div>
              <h2 className="serif" style={{ margin: 0 }}>Why Buyers & Sellers Trust Ocean@9</h2>
              <p className="muted small" style={{ margin: "4px 0 0" }}>Built specifically to eliminate land disputes and hidden title issues</p>
            </div>
          </div>
          <div className="checks" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            <div className="card check-card" style={{ background: "var(--bg)" }}>
              <div className="num">🔍</div>
              <h3>Physical Boundary Audit</h3>
              <p className="muted small" style={{ margin: 0 }}>Every property is surveyed on foot to verify approach roads, exact frontage, and clear demarcation.</p>
            </div>
            <div className="card check-card" style={{ background: "var(--bg)" }}>
              <div className="num">📜</div>
              <h3>30-Year Mother Deed Tracing</h3>
              <p className="muted small" style={{ margin: 0 }}>Our legal team inspects Encumbrance Certificates (Nil EC) and government revenue records.</p>
            </div>
            <div className="card check-card" style={{ background: "var(--bg)" }}>
              <div className="num">🔒</div>
              <h3>Private Digilocker Vault</h3>
              <p className="muted small" style={{ margin: 0 }}>Serious buyers unlock complete legal documents and lawyers' verdicts without endless broker calls.</p>
            </div>
            <div className="card check-card" style={{ background: "var(--bg)" }}>
              <div className="num">🛡️</div>
              <h3>Refundable Token Protection</h3>
              <p className="muted small" style={{ margin: 0 }}>Transparent token advance escrow. If legal conditions are not met, your advance is protected.</p>
            </div>
          </div>
        </div>
      </section>

      {places.length > 0 && (
        <section className="section tight">
          <div className="container">
            <h2 className="serif">Popular areas in Mysore</h2>
            <p className="muted small" style={{ marginTop: -4, marginBottom: 14 }}>Browse verified properties across top residential layouts</p>
            <div className="row wrap" style={{ gap: 10 }}>
              {places.map((l) => <Link key={l.id} to={`/search?locality=${l.id}`} className="place">📍 {l.name}</Link>)}
            </div>
          </div>
        </section>
      )}

      <section className="section tight">
        <div className="container faq-wrap">
          <h2 className="serif">Common questions</h2>
          <div className="faq">
            {FAQ.map(([qn, a], i) => (
              <div key={qn} className={`faq-item ${open === i ? "open" : ""}`}>
                <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>{qn}<span>{open === i ? "−" : "+"}</span></button>
                {open === i && <p>{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section tight">
        <div className="container">
          <div className="cta-band">
            <div>
              <h2 className="serif" style={{ margin: "0 0 6px" }}>Own a plot or house?</h2>
              <p style={{ margin: 0, opacity: .85 }}>Post it free. Our team calls you, visits the property and checks the documents before it goes live.</p>
            </div>
            <Link className="btn accent" to="/post">Post your property</Link>
          </div>
        </div>
      </section>
    </>
  );
}
