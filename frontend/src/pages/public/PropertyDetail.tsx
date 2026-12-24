import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, openProtected } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useAuth } from "../../lib/auth";
import { useUi } from "../../lib/ui";
import { area, cap, dateShort, money, plotSize, rupees } from "../../lib/format";
import { Badge, ErrorBox, ListingMap, Modal, Spinner } from "../../components/common";

export default function PropertyDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useUi();
  const nav = useNavigate();
  const { data: p, loading, error, reload } = useLoad(() => api.get<any>(`/api/public/properties/${id}`), [id, user?.id]);
  const [busy, setBusy] = useState(false);
  const [showVault, setShowVault] = useState(false);
  const [vault, setVault] = useState<any>(null);
  const [showUnlock, setShowUnlock] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);

  if (loading) return <Spinner />;
  if (error || !p) return <ErrorBox message={error ?? "Listing not found"} retry={reload} />;

  const needLogin = () => {
    toast("Please sign in to continue");
    nav("/login", { state: { from: `/property/${id}` } });
  };

  async function interested() {
    if (!user) return needLogin();
    setBusy(true);
    try {
      const r = await api.post("/api/account/enquiries", { propertyId: p.id });
      toast(r.alreadySent ? "You have already shown interest. Our team will call you shortly." : "Thank you! Our Mysore CRM team will call you within 2 business hours.", "ok");
    } catch (e) {
      toast((e as ApiError).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!user) return needLogin();
    try {
      if (p.shortlisted) await api.del(`/api/account/shortlist/${p.id}`);
      else await api.put(`/api/account/shortlist/${p.id}`);
      reload();
      toast(p.shortlisted ? "Removed from shortlist" : "Saved to your shortlist ♥", "ok");
    } catch (e) {
      toast((e as ApiError).message, "error");
    }
  }

  async function openVault() {
    try {
      setVault(await api.get(`/api/account/properties/${p.id}/vault`));
      setShowVault(true);
    } catch {
      setShowUnlock(true);
    }
  }

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: p.title, url });
      } catch {
        /* user dismissed share dialog */
      }
    } else {
      await navigator.clipboard?.writeText(url);
      toast("Property link copied to clipboard", "ok");
    }
  }

  const v = p.verification ?? {};
  const media = (p.media as { id: number; type: string; url: string }[]) ?? [];
  const photos = media.filter((m) => m.type === "photo");
  const video = media.find((m) => m.type === "video");

  return (
    <div className="container section tight">
      {/* Top Breadcrumb & Quick Actions Bar */}
      <div className="detail-top-nav">
        <div className="breadcrumbs">
          <Link to="/">Home</Link>
          <span>›</span>
          <Link to={`/search?type=${p.type}`}>{cap(p.type)}s</Link>
          <span>›</span>
          <Link to={`/search?locality=${p.localityId ?? ""}`}>{p.locality}</Link>
          <span>›</span>
          <span className="current">#{p.id} {p.title}</span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button className={`btn ghost sm ${p.shortlisted ? "saved" : ""}`} onClick={save}>
            {p.shortlisted ? "♥ Saved" : "♡ Save"}
          </button>
          <button className="btn ghost sm" onClick={share} title="Share listing">
            ↗ Share
          </button>
        </div>
      </div>

      {/* Property Title & Highlights Header */}
      <div className="detail-header card pad" style={{ marginBottom: 18 }}>
        <div className="detail-header-left">
          <div className="row wrap" style={{ gap: 8, marginBottom: 8 }}>
            <span className="verified">✓ 100% Verified by Ocean@9</span>
            <Badge value={p.status} text={p.status === "live" ? "Live on Market" : cap(p.status)} />
            <span className="chip">{cap(p.type)}</span>
            {p.khata && <span className="chip good">🏛️ {p.khata}</span>}
            {p.approval && <span className="chip">📜 {p.approval}</span>}
          </div>
          <h1 style={{ margin: "4px 0 6px", fontSize: "clamp(1.5rem, 3.5vw, 2.2rem)" }}>{p.title}</h1>
          <div className="muted" style={{ fontSize: "0.95rem" }}>
            📍 {p.locality ? `${p.locality}, ` : ""}{p.city} · Available for {cap(p.purpose)}
          </div>
        </div>

        <div className="detail-header-price">
          <div className="price" style={{ fontSize: "2rem", color: "var(--brand-dark)" }}>
            {money(p.price)}
          </div>
          {p.pricePerSqft && (
            <div className="sqft-pill">
              ₹{p.pricePerSqft.toLocaleString("en-IN")} / sq ft
            </div>
          )}
        </div>
      </div>

      {/* Gallery Showcase */}
      <div className={`gallery n${Math.min(photos.length, 3)}`}>
        {photos.slice(0, 3).map((m, i) => (
          <button key={m.id} type="button" className="gimg" onClick={() => setZoom(i)} aria-label={`Open photo ${i + 1} of ${photos.length}`}>
            <img src={m.url} alt={`${p.title} photo ${i + 1}`} />
            {i === 2 && photos.length > 3 && <span className="more">+{photos.length - 3} more photos</span>}
          </button>
        ))}
        {!photos.length && (
          <div style={{ height: "100%", background: "linear-gradient(135deg,#cfd8dc,#eceff1)", display: "grid", placeItems: "center", color: "var(--muted)", fontWeight: 600 }}>
            📷 Photos being processed
          </div>
        )}
      </div>

      {video && <video src={video.url} controls style={{ width: "100%", marginTop: 12, borderRadius: 16, maxHeight: 420 }} />}

      {/* Main Grid: Details & Sticky Sidebar */}
      <div className="detail" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 20 }}>
          {/* Key Facts Summary Cards */}
          <div className="keyfacts">
            <div>
              <span>Property Area</span>
              <b>{area(p.area)}</b>
            </div>
            {plotSize(p.widthFt, p.lengthFt) && (
              <div>
                <span>Dimensions</span>
                <b>{plotSize(p.widthFt, p.lengthFt)}</b>
              </div>
            )}
            {p.facing && (
              <div>
                <span>Facing Direction</span>
                <b>🧭 {p.facing} Facing</b>
              </div>
            )}
            {p.khata && (
              <div>
                <span>Revenue Khata</span>
                <b>{p.khata}</b>
              </div>
            )}
            {p.approval && (
              <div>
                <span>Approval Authority</span>
                <b>{p.approval}</b>
              </div>
            )}
          </div>

          {/* Description & Overview */}
          <div className="card pad">
            <h3 style={{ marginTop: 0, marginBottom: 12 }}>Property Overview</h3>
            <div className="kv" style={{ marginBottom: 14 }}>
              <div><span>Property Type</span><b>{cap(p.type)}</b></div>
              <div><span>Transaction</span><b>Direct {cap(p.purpose)}</b></div>
              <div><span>City & Locality</span><b>{p.locality ? `${p.locality}, ` : ""}{p.city}</b></div>
              {p.pricePerSqft && <div><span>Rate per Sq Ft</span><b>{rupees(p.pricePerSqft)} / sq ft</b></div>}
            </div>
            {p.description ? (
              <div style={{ lineHeight: 1.7, color: "var(--ink)", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                {p.description}
              </div>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>Verified direct owner listing in {p.locality ?? p.city}.</p>
            )}
          </div>

          {/* Location & Scaled Plot Boundary Visualizer */}
          {p.lat != null && p.lng != null && (
            <div className="card pad">
              <h3 style={{ marginTop: 0, marginBottom: 8 }}>Location & Demarcation</h3>
              <div className="dims">
                {p.widthFt && p.lengthFt && (() => {
                  const k = 64 / Math.max(p.widthFt, p.lengthFt);
                  return (
                    <div className="shape" style={{ width: p.widthFt * k, height: p.lengthFt * k }} aria-hidden>
                      {p.widthFt}′ × {p.lengthFt}′
                    </div>
                  );
                })()}
                <div>
                  <b style={{ fontSize: "1.05rem" }}>📍 {p.locality ? `${p.locality}, ` : ""}{p.city}</b>
                  {p.widthFt && p.lengthFt && (
                    <div className="small muted" style={{ marginTop: 2 }}>
                      {plotSize(p.widthFt, p.lengthFt)} · {area(p.area)} {p.facing ? ` · ${p.facing} facing` : ""}
                    </div>
                  )}
                  <div className="small muted" style={{ marginTop: 2 }}>Exact door number and mother deed copies are shared in the legal vault.</div>
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <ListingMap items={[p]} single satellite height={340} />
              </div>
            </div>
          )}

          {/* Ocean@9 3-Step Verification Audit */}
          <div className="card pad" style={{ borderLeft: "4px solid var(--good)" }}>
            <div className="row between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>🛡️ Ocean@9 3-Step Verification Audit</h3>
              <span className="badge good">100% Passed</span>
            </div>
            <p className="muted small" style={{ marginBottom: 16 }}>
              Unlike generic classifieds, our team personally walked this site, audited 30-year mother deeds, and obtained senior management sign-off before publishing.
            </p>
            <div className="steps-v">
              <div className="s">
                <span className={`tick ${v.fieldAssessment ? "done" : ""}`}>{v.fieldAssessment ? "✓" : ""}</span>
                <div>
                  <b>1. Field & Boundary Assessment</b>
                  <div className="muted small">Road width, corner boundaries, and physical coordinates verified on foot.</div>
                </div>
              </div>
              <div className="s">
                <span className={`tick ${v.legalOpinion ? "done" : ""}`}>{v.legalOpinion ? "✓" : ""}</span>
                <div>
                  <b>2. Legal Title & 30-Year Mother Deed Tracing</b>
                  <div className="muted small">Encumbrance Certificate (Nil EC) & Mysore revenue records audited.</div>
                </div>
              </div>
              <div className="s">
                <span className={`tick ${v.managementApproval ? "done" : ""}`}>{v.managementApproval ? "✓" : ""}</span>
                <div>
                  <b>3. Senior Management Sign-off</b>
                  <div className="muted small">Verified pricing, clear owner KYC, and approval for live publication.</div>
                </div>
              </div>
            </div>
          </div>

          {/* Project Layout Units Table (if part of a project) */}
          {p.project && (
            <div className="card pad">
              <h3 style={{ marginTop: 0 }}>{p.project.name}</h3>
              <div className="row wrap" style={{ marginBottom: 12, gap: 8 }}>
                <span className="chip">Authority: {p.project.approvalAuthority}</span>
                <span className="chip">RERA: {p.project.reraNumber}</span>
              </div>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Unit / Plot</th>
                      <th>Size</th>
                      <th>Facing</th>
                      <th>Price</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.units.map((u: any) => (
                      <tr
                        key={u.id}
                        className={u.id === p.id ? "" : "click"}
                        onClick={() => u.id !== p.id && nav(`/property/${u.id}`)}
                        style={u.id === p.id ? { background: "#e8f5f6", fontWeight: 700 } : undefined}
                      >
                        <td>{u.title.replace(/.*- /, "")}</td>
                        <td>{area(u.area)}</td>
                        <td>{u.facing ?? "-"}</td>
                        <td>{money(u.price)}</td>
                        <td>
                          <Badge value={u.status === "live" ? "approved" : u.status} text={u.status === "live" ? "Available" : "Sold"} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Action Sidebar */}
        <aside className="sticky-card stack" style={{ gap: 16 }}>
          <div className="card pad" style={{ boxShadow: "var(--shadow-lg)" }}>
            <div className="muted small" style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700 }}>
              Direct Price
            </div>
            <div className="price" style={{ fontSize: "2rem", color: "var(--brand-dark)", margin: "4px 0" }}>
              {money(p.price)}
            </div>
            {p.pricePerSqft && (
              <div className="muted small">
                ₹{p.pricePerSqft.toLocaleString("en-IN")} per sq ft · No hidden brokerage
              </div>
            )}

            <div className="stack" style={{ marginTop: 18, gap: 10 }}>
              <button className="btn accent block" disabled={busy} onClick={interested}>
                {busy ? "Sending Inquiry…" : "I’m Interested — Request Visit"}
              </button>

              <a
                className="btn ghost block"
                style={{ borderColor: "#25D366", color: "#128C7E", background: "#f0fdf4" }}
                href={`https://wa.me/919845000001?text=${encodeURIComponent(`Hi Ocean@9, I'm interested in ${p.title} (Property ID #${p.id}): ${window.location.href}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                💬 WhatsApp Us Direct
              </a>
            </div>

            <p className="muted center small" style={{ margin: "14px 0 0", fontSize: "0.8rem" }}>
              ⚡ Free site visit · Direct seller meeting · 0% commission on select plots
            </p>
          </div>

          {/* Digilocker Document Vault Box */}
          <div className="vault card pad">
            <div className="row" style={{ gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: "1.3rem" }}>🔒</span>
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>Digilocker Legal Vault</h3>
            </div>

            {v.legalVerdict && (
              <div className="row wrap" style={{ marginBottom: 8, gap: 6 }}>
                <span className="small muted">Lawyer Verdict:</span>
                <Badge value={v.legalVerdict} />
              </div>
            )}

            <p className="small muted" style={{ lineHeight: 1.5, marginBottom: 12 }}>
              {p.vaultUnlocked
                ? "Your document access is unlocked. You can download and inspect all certified title papers."
                : "Includes certified Sale Deed, Khata Certificate, 30-Year Encumbrance Certificate (Nil EC), and lawyer's written opinion."}
            </p>

            <button
              className="btn block"
              onClick={p.vaultUnlocked ? openVault : () => (user ? setShowUnlock(true) : needLogin())}
            >
              {p.vaultUnlocked ? "📂 Open Legal Documents" : "🔓 Unlock Document Vault"}
            </button>
          </div>
        </aside>
      </div>

      {/* Floating Mobile Bottom Call-To-Action */}
      <div className="mobile-cta">
        <button className="btn accent grow" disabled={busy} onClick={interested}>
          {busy ? "Sending…" : "I’m Interested"}
        </button>
        <button className="btn ghost sm" onClick={save}>
          {p.shortlisted ? "♥" : "♡"}
        </button>
        <button className="btn ghost sm" onClick={share}>
          ↗
        </button>
      </div>

      {/* Lightbox Viewer */}
      {zoom != null && photos[zoom] && (
        <div className="lightbox" onClick={() => setZoom(null)} role="dialog" aria-modal="true" aria-label="Photo viewer">
          <button className="lb-x" onClick={() => setZoom(null)} aria-label="Close">
            ✕
          </button>
          {photos.length > 1 && (
            <button
              className="lb-nav prev"
              aria-label="Previous photo"
              onClick={(e) => {
                e.stopPropagation();
                setZoom((zoom + photos.length - 1) % photos.length);
              }}
            >
              ‹
            </button>
          )}
          <img src={photos[zoom].url} alt={`${p.title} photo ${zoom + 1}`} onClick={(e) => e.stopPropagation()} />
          {photos.length > 1 && (
            <button
              className="lb-nav next"
              aria-label="Next photo"
              onClick={(e) => {
                e.stopPropagation();
                setZoom((zoom + 1) % photos.length);
              }}
            >
              ›
            </button>
          )}
          <span className="lb-count">
            {zoom + 1} / {photos.length}
          </span>
        </div>
      )}

      {/* Unlock Digilocker Modal */}
      {showUnlock && (
        <Modal title="Unlock Legal Document Vault" onClose={() => setShowUnlock(false)}>
          <p style={{ lineHeight: 1.6 }}>
            Our team protects both buyers and sellers from casual brokers. A <b>refundable token advance</b> unlocks certified title documents and written legal opinions.
          </p>
          <ol className="muted small" style={{ paddingLeft: 18, lineHeight: 1.8 }}>
            <li>
              Tap <b>I’m interested</b> to schedule an on-site visit with our local agent.
            </li>
            <li>We perform a standard buyer identity & seriousness verification.</li>
            <li>Upon refundable token deposit, the full legal vault is instantly unlocked in your account.</li>
          </ol>
          <button
            className="btn block accent"
            style={{ marginTop: 14 }}
            onClick={() => {
              setShowUnlock(false);
              interested();
            }}
          >
            Request Buyer Access
          </button>
        </Modal>
      )}

      {/* View Digilocker Documents Modal */}
      {showVault && vault && (
        <Modal title="Digilocker Certified Title Papers" onClose={() => setShowVault(false)}>
          {vault.legalOpinion && (
            <div className="card pad" style={{ marginBottom: 14, background: "var(--brand-light)" }}>
              <div className="row between" style={{ marginBottom: 6 }}>
                <b>Legal Counsel Verdict</b>
                <Badge value={vault.legalOpinion.verdict} />
              </div>
              <p style={{ margin: 0, fontSize: "0.92rem", lineHeight: 1.5 }}>{vault.legalOpinion.summary}</p>
            </div>
          )}
          <div className="stack" style={{ gap: 8 }}>
            {vault.documents.map((d: any) => (
              <div key={d.id} className="row between card pad" style={{ padding: "12px 14px" }}>
                <div>
                  <b style={{ fontSize: "0.95rem" }}>📄 {d.category}</b>
                  <div className="small muted">{dateShort(d.createdAt)}</div>
                </div>
                <button
                  className="btn ghost sm"
                  onClick={() =>
                    openProtected(`/api/account/documents/${d.id}/download`, d.name).catch((e) => toast(e.message, "error"))
                  }
                >
                  Download ↓
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
