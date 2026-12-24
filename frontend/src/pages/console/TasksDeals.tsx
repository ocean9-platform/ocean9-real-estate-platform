import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { useAuth } from "../../lib/auth";
import { dateShort, isOverdue, label, money, rupees } from "../../lib/format";
import { Badge, Empty, ErrorBox, Field, Modal, Spinner } from "../../components/common";

/** "My tasks": phone-first cards so agents can work in the field. */
export function Tasks() {
  const { user } = useAuth();
  const { toast } = useUi();
  const [all, setAll] = useState(false);
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>(`/api/console/tasks${all ? "?all=1" : ""}`), [all]);
  const [task, setTask] = useState<any>(null);
  const [findings, setFindings] = useState("");
  const mgr = ["management", "admin", "crm"].includes(user!.role);

  async function done() {
    try { await api.post(`/api/console/tasks/${task.id}/complete`, { findings }); toast("Task done. The next step has opened.", "ok"); setTask(null); setFindings(""); reload(); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }
  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>{mgr && !all && ["management", "admin"].includes(user!.role) ? "Stuck tasks" : "My tasks"}</h2>
        {mgr && <div className="view-toggle"><button className={!all ? "on" : ""} onClick={() => setAll(false)}>{["management", "admin"].includes(user!.role) ? "Stuck" : "Mine"}</button><button className={all ? "on" : ""} onClick={() => setAll(true)}>All open</button></div>}</div>
      {loading ? <Spinner /> : error ? <ErrorBox message={error} retry={reload} /> : !data?.length ? <Empty><div style={{ fontSize: "2.5rem" }}>🎉</div>No open tasks. Nice work.</Empty> : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
          {data.map((t) => (
            <div key={t.id} className={`card task ${t.escalated ? "esc" : ""}`}>
              <div className="row between"><Badge value={t.status} />{t.escalated ? <span className="badge bad">⚠ Overdue</span> : null}</div>
              <b>{t.title}</b>
              <Link to={`/console/properties/${t.propertyId}`}>{t.propertyTitle}</Link>
              <div className="small muted">📍 {t.locality ?? t.city} · Due <span style={isOverdue(t.deadline) ? { color: "var(--bad)", fontWeight: 700 } : undefined}>{dateShort(t.deadline)}</span>{t.assigneeName && ` · ${t.assigneeName}`}</div>
              <div className="row">
                <Link className="btn ghost sm grow" to={`/console/properties/${t.propertyId}`}>Open</Link>
                {t.status === "in_progress" && t.stepKey !== "management_approval" && <button className="btn sm grow" onClick={() => { setTask(t); setFindings(""); }}>Record findings</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {task && (
        <Modal title={task.title} onClose={() => setTask(null)}>
          <p className="muted small">{task.propertyTitle}</p>
          <Field label="Findings"><textarea className="input" value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="What did you find?" /></Field>
          <p className="small muted">Legal checks need the legal opinion saved; media needs at least one photo uploaded (on the property page).</p>
          <button className="btn good block" disabled={findings.trim().length < 3} onClick={done}>Mark done</button>
        </Modal>
      )}
    </>
  );
}

const STAGES = ["interest", "token_advance", "agreement", "registration", "title_transfer", "done", "cancelled"];

/** Deals board by stage (TX-1). */
export function Deals() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>("/api/console/deals"), []);
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? ""} retry={reload} />;
  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Deals</h2></div>
      <div className="board">
        {STAGES.map((s) => {
          const items = data.filter((d) => d.stage === s);
          return (
            <div key={s} className="col"><h4><span>{label(s)}</span><span>{items.length}</span></h4>
              {items.map((d) => (
                <div key={d.id} className="dealcard" onClick={() => nav(`/console/deals/${d.id}`)}>
                  <b>{d.propertyTitle}</b>
                  <div className="small muted">Buyer: {d.buyerName}</div>
                  <div className="row between small" style={{ marginTop: 6 }}><span>{money(d.price)}</span><span>{d.documentsUnlocked ? "🔓" : "🔒"} {d.tokenAmount ? `Token ${rupees(d.tokenAmount)}` : ""}</span></div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

export function DealDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useUi();
  const { data, loading, error, reload } = useLoad(() => api.get<any>(`/api/console/deals/${id}`), [id]);
  const [token, setToken] = useState({ amount: "", mode: "bank_transfer", reference: "" });
  const [price, setPrice] = useState("");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? ""} retry={reload} />;
  const { deal: d, tokens, retentionPercent } = data;
  const isMgr = ["management", "admin"].includes(user!.role);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok, "ok"); reload(); } catch (e) { toast((e as ApiError).message, "error"); } };
  const idx = STAGES.indexOf(d.stage);
  const nextStage = STAGES[idx + 1] && d.stage !== "cancelled" && d.stage !== "done" ? STAGES[idx + 1] : null;
  const vetted = d.vetting_identity && d.vetting_seriousness && d.vetting_financial;

  return (
    <>
      <div className="page-head"><div><Link to="/console/deals" className="small">← Deals</Link><h2 style={{ margin: "4px 0 0" }}>{d.property_title} <Badge value={d.stage} /></h2><span className="muted">Buyer {d.buyer_name} ({d.buyer_phone}) · Seller {d.seller_name ?? "-"}</span></div>
        <div className="row wrap">
          {nextStage && nextStage !== "cancelled" && <button className="btn" onClick={() => act(() => api.patch(`/api/console/deals/${id}`, nextStage === "registration" ? { stage: nextStage, registrationDate: new Date().toISOString().slice(0, 10) } : { stage: nextStage }), `Moved to ${label(nextStage)}`)}>Move to {label(nextStage)}</button>}
          {d.stage !== "done" && d.stage !== "cancelled" && <button className="btn danger" onClick={() => act(() => api.patch(`/api/console/deals/${id}`, { stage: "cancelled" }), "Deal cancelled")}>Cancel deal</button>}
        </div>
      </div>
      <div className="flow" style={{ marginBottom: 16 }}>{STAGES.slice(0, 6).map((s, i) => <div key={s} className={`st ${i < idx || d.stage === "done" ? "done" : i === idx ? "progress" : "locked"}`}>{label(s)}</div>)}</div>
      <div className="two">
        <div className="card pad">
          <h3>Buyer vetting</h3>
          <p>{vetted ? <Badge value="done" text="All checks complete" /> : <Badge value="warn" text="Checklist incomplete" />} <Link to={`/console/customers/${d.buyer_customer_id}`}>Open customer</Link></p>
          <h3>Documents</h3>
          <p>{d.documents_unlocked ? "🔓 Unlocked for this buyer" : "🔒 Locked. Record the token (or waive it), then unlock."}</p>
          <div className="row wrap">
            <button className="btn" onClick={() => act(() => api.post(`/api/console/deals/${id}/documents-access`, { unlocked: !d.documents_unlocked }), d.documents_unlocked ? "Documents locked" : "Documents unlocked")}>{d.documents_unlocked ? "Lock documents" : "Unlock documents"}</button>
            {isMgr && <button className="btn ghost" onClick={() => act(() => api.post(`/api/console/deals/${id}/waive-token`), "Token waived and documents unlocked")}>Waive token</button>}
          </div>
          {d.title_transfer_due && <p style={{ marginTop: 14 }}>Title transfer due: <b>{dateShort(d.title_transfer_due)}</b> (60 days after registration)</p>}
        </div>
        <div className="card pad">
          <h3>Token advance</h3>
          {tokens.map((t: any) => (
            <div key={t.id} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <div><b>{rupees(t.amount)}</b> <Badge value={t.status} /><div className="small muted">{t.mode} {t.reference} · {dateShort(t.created_at)}{t.status !== "received" && t.status !== "waived" && ` · refunded ${rupees(t.refund_amount)}, kept ${rupees(t.retained_amount)}`}</div></div>
              {t.status === "received" && <div className="row"><button className="btn ghost sm" onClick={() => act(async () => { const r = await api.post(`/api/console/deals/${id}/tokens/${t.id}/refund`, { waiveRetention: false }); toast(`Refund ${rupees(r.refunded)}, retained ${rupees(r.retained)}`); }, "Buyer declined. Token refunded.")}>Refund ({retentionPercent}% kept)</button>{isMgr && <button className="btn ghost sm" onClick={() => act(() => api.post(`/api/console/deals/${id}/tokens/${t.id}/refund`, { waiveRetention: true }), "Full refund")}>Full refund</button>}</div>}
            </div>
          ))}
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="form-grid"><Field label="Amount (₹)"><input className="input" inputMode="numeric" value={token.amount} onChange={(e) => setToken({ ...token, amount: e.target.value.replace(/\D/g, "") })} /></Field>
              <Field label="Mode"><select className="input" value={token.mode} onChange={(e) => setToken({ ...token, mode: e.target.value })}><option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="cheque">Cheque</option></select></Field></div>
            <Field label="Reference"><input className="input" value={token.reference} onChange={(e) => setToken({ ...token, reference: e.target.value })} /></Field>
            <button className="btn" disabled={!token.amount} onClick={() => act(async () => { await api.post(`/api/console/deals/${id}/tokens`, { amount: Number(token.amount), mode: token.mode, reference: token.reference || undefined }); setToken({ amount: "", mode: "bank_transfer", reference: "" }); }, "Token recorded")}>Record token received</button>
          </div>
        </div>
        <div className="card pad">
          <h3>Agreement</h3>
          <div className="row"><input className="input" inputMode="numeric" placeholder="Agreed price (₹)" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} /><button className="btn" disabled={!price} onClick={() => act(() => api.patch(`/api/console/deals/${id}`, { agreedPrice: Number(price), agreementDate: new Date().toISOString().slice(0, 10) }), "Saved")}>Save</button></div>
          <p className="muted small" style={{ marginTop: 10 }}>Agreed price: <b>{rupees(d.agreed_price)}</b> · Agreement: {dateShort(d.agreement_date)} · Registration: {dateShort(d.registration_date)}</p>
          <p className="small muted">Moving to <b>Done</b> after title transfer updates the property’s ownership history and marks it sold.</p>
        </div>
      </div>
    </>
  );
}
