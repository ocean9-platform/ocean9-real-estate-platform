import { useState } from "react";
import { useNavigate, useSearchParams, useParams, Link } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { useAuth } from "../../lib/auth";
import { dateShort, label, rupees, isOverdue } from "../../lib/format";
import { Badge, Empty, ErrorBox, Field, Modal, Spinner } from "../../components/common";

const STATUSES = ["new", "contacted", "qualified", "converted", "dropped"];
const SOURCES = ["direct", "referral", "social", "broker", "campaign", "website"];

export function Leads() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { toast } = useUi();
  const [adding, setAdding] = useState(false);
  const qs = sp.toString();
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>(`/api/console/leads?${qs}`), [qs]);
  const staff = useLoad(() => api.get<any[]>("/api/console/leads/meta/assignees"), []);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };

  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Leads</h2><button className="btn" onClick={() => setAdding(true)}>+ Add lead</button></div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={!sp.get("status") ? "on" : ""} onClick={() => set("status", "")}>All</button>
        {STATUSES.map((s) => <button key={s} className={sp.get("status") === s ? "on" : ""} onClick={() => set("status", s)} style={{ textTransform: "capitalize" }}>{s}</button>)}
      </div>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <select className="input" style={{ width: 160 }} value={sp.get("source") ?? ""} onChange={(e) => set("source", e.target.value)}><option value="">All sources</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input" style={{ width: 200 }} value={sp.get("assignedTo") ?? ""} onChange={(e) => set("assignedTo", e.target.value)}><option value="">Anyone</option>{staff.data?.filter((u) => u.role === "crm").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      </div>
      <div className="card table-wrap">
        {loading ? <Spinner /> : error ? <ErrorBox message={error} retry={reload} /> : !data?.length ? <Empty>No leads match.</Empty> : (
          <table className="t"><thead><tr><th>Lead</th><th>Type</th><th>Source</th><th>Budget</th><th>Status</th><th>Assigned to</th><th>Next follow-up</th></tr></thead>
            <tbody>{data.map((l) => (
              <tr key={l.id} className="click" onClick={() => nav(`/console/leads/${l.id}`)}>
                <td><b>{l.name}</b><div className="small muted">{l.phone ?? l.email}</div></td>
                <td style={{ textTransform: "capitalize" }}>{l.type}</td><td style={{ textTransform: "capitalize" }}>{l.source}</td>
                <td>{rupees(l.budget)}</td><td><Badge value={l.status} /></td><td>{l.assignedName ?? "Unassigned"}</td>
                <td style={isOverdue(l.nextFollowUp) && !["converted", "dropped"].includes(l.status) ? { color: "var(--bad)", fontWeight: 700 } : undefined}>{dateShort(l.nextFollowUp)}</td>
              </tr>))}
            </tbody></table>
        )}
      </div>
      {adding && <AddLead staff={staff.data ?? []} onClose={() => setAdding(false)} onDone={() => { setAdding(false); toast("Lead added", "ok"); reload(); }} />}
    </>
  );
}

function AddLead({ staff, onClose, onDone }: { staff: any[]; onClose: () => void; onDone: () => void }) {
  const { toast } = useUi();
  const [f, setF] = useState({ name: "", phone: "", email: "", type: "buyer", source: "direct", budget: "", location: "", assignedTo: "", nextFollowUp: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  async function save() {
    setBusy(true);
    try {
      await api.post("/api/console/leads", {
        name: f.name, type: f.type, source: f.source, phone: f.phone || undefined, email: f.email || undefined,
        budget: f.budget ? Number(f.budget) : undefined, location: f.location || undefined, notes: f.notes || undefined,
        assignedTo: f.assignedTo ? Number(f.assignedTo) : undefined, nextFollowUp: f.nextFollowUp || undefined,
      });
      onDone();
    } catch (e) { const a = e as ApiError; toast(a.fields?.[0] ? `${a.fields[0].field}: ${a.fields[0].message}` : a.message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal title="Add lead" onClose={onClose}>
      <div className="form-grid">
        <Field label="Name" full><input className="input" value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Mobile"><input className="input" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Type"><select className="input" value={f.type} onChange={(e) => set("type", e.target.value)}><option value="buyer">Buyer</option><option value="seller">Seller</option></select></Field>
        <Field label="Source"><select className="input" value={f.source} onChange={(e) => set("source", e.target.value)}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Budget (₹)"><input className="input" inputMode="numeric" value={f.budget} onChange={(e) => set("budget", e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Location"><input className="input" value={f.location} onChange={(e) => set("location", e.target.value)} /></Field>
        <Field label="Assign to"><select className="input" value={f.assignedTo} onChange={(e) => set("assignedTo", e.target.value)}><option value="">Me</option>{staff.filter((u) => u.role === "crm").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
        <Field label="Next follow-up"><input className="input" type="date" value={f.nextFollowUp} onChange={(e) => set("nextFollowUp", e.target.value)} /></Field>
        <Field label="Notes" full><textarea className="input" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
      </div>
      <button className="btn block" style={{ marginTop: 14 }} disabled={busy || f.name.length < 2} onClick={save}>{busy ? "Saving…" : "Save lead"}</button>
    </Modal>
  );
}

export function LeadDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast } = useUi();
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoad(() => api.get<any>(`/api/console/leads/${id}`), [id]);
  const staff = useLoad(() => api.get<any[]>("/api/console/leads/meta/assignees"), []);
  const [note, setNote] = useState({ channel: "call", notes: "", followUpDate: "" });
  const [drop, setDrop] = useState(false);
  const [reason, setReason] = useState("");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Not found"} retry={reload} />;
  const { lead, interactions, requirements } = data;
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok, "ok"); reload(); } catch (e) { toast((e as ApiError).message, "error"); } };

  return (
    <>
      <div className="page-head">
        <div><Link to="/console/leads" className="small">← Leads</Link><h2 style={{ margin: "4px 0 0" }}>{lead.name} <Badge value={lead.status} /></h2></div>
        <div className="row wrap">
          {lead.status === "new" && <button className="btn ghost" onClick={() => act(() => api.patch(`/api/console/leads/${id}`, { status: "contacted" }), "Marked contacted")}>Mark contacted</button>}
          {["new", "contacted"].includes(lead.status) && <button className="btn ghost" onClick={() => act(() => api.patch(`/api/console/leads/${id}`, { status: "qualified" }), "Qualified")}>Qualify</button>}
          {lead.status !== "converted" && lead.status !== "dropped" && <button className="btn good" onClick={() => act(async () => { const r = await api.post(`/api/console/leads/${id}/convert`); nav(`/console/customers/${r.customerId}`); }, "Converted to customer")}>Convert to customer</button>}
          {lead.status !== "dropped" && lead.status !== "converted" && <button className="btn danger" onClick={() => setDrop(true)}>Drop</button>}
        </div>
      </div>
      <div className="two">
        <div className="card pad">
          <h3>Details</h3>
          <div className="kv">
            <div><span>Phone</span><b>{lead.phone ?? "-"}</b></div><div><span>Email</span><b>{lead.email ?? "-"}</b></div>
            <div><span>Type</span><b style={{ textTransform: "capitalize" }}>{lead.lead_type}</b></div><div><span>Source</span><b style={{ textTransform: "capitalize" }}>{lead.source}</b></div>
            <div><span>Budget</span><b>{rupees(lead.budget)}</b></div><div><span>City</span><b>{lead.city}</b></div>
            <div><span>Looking for</span><b style={{ textTransform: "capitalize" }}>{label(lead.property_type) || "-"}</b></div><div><span>Next follow-up</span><b>{dateShort(lead.next_follow_up)}</b></div>
          </div>
          {lead.drop_reason && <p className="err" style={{ marginTop: 12 }}>Dropped: {lead.drop_reason}</p>}
          {lead.notes && <p style={{ marginTop: 12, whiteSpace: "pre-wrap" }}>{lead.notes}</p>}
          <Field label="Assigned to">
            <select className="input" value={lead.assigned_to ?? ""} onChange={(e) => act(() => api.patch(`/api/console/leads/${id}`, { assignedTo: e.target.value ? Number(e.target.value) : null }), "Reassigned")} disabled={!["crm", "admin", "management"].includes(user!.role)}>
              <option value="">Unassigned</option>{staff.data?.filter((u) => u.role === "crm").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="card pad">
          <h3>Log an interaction</h3>
          <div className="stack">
            <div className="seg">{["call", "whatsapp", "message", "email", "visit", "note"].map((c) => <button key={c} className={note.channel === c ? "on" : ""} onClick={() => setNote({ ...note, channel: c })} style={{ textTransform: "capitalize" }}>{c}</button>)}</div>
            <textarea className="input" placeholder="What was discussed?" value={note.notes} onChange={(e) => setNote({ ...note, notes: e.target.value })} />
            <div className="row"><Field label="Next follow-up"><input className="input" type="date" value={note.followUpDate} onChange={(e) => setNote({ ...note, followUpDate: e.target.value })} /></Field></div>
            <button className="btn" disabled={!note.notes.trim()} onClick={() => act(async () => { await api.post(`/api/console/leads/${id}/interactions`, { channel: note.channel, notes: note.notes, ...(note.followUpDate ? { followUpDate: note.followUpDate } : {}) }); setNote({ channel: "call", notes: "", followUpDate: "" }); }, "Logged")}>Save</button>
          </div>
        </div>
      </div>
      {requirements?.length > 0 && (
        <div className="card pad" style={{ marginTop: 18 }}>
          <h3>Requirements from the website</h3>
          {requirements.map((r: any) => (
            <div key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <div className="kv">
                <div><span>Looking for</span><b style={{ textTransform: "capitalize" }}>{label(r.propertyType) || "Any"} · {r.purpose}</b></div>
                <div><span>Locality</span><b>{r.locality ?? "Any"}</b></div>
                <div><span>Budget</span><b>{r.budgetMin ? `${rupees(r.budgetMin)} to ` : "Up to "}{r.budgetMax ? rupees(r.budgetMax) : "-"}</b></div>
                <div><span>Min size</span><b>{r.areaMin ? `${r.areaMin} sq ft` : "-"}</b></div>
              </div>
              {r.notes && <p style={{ margin: "8px 0 0" }}>{r.notes}</p>}
              <div className="small muted">Received {dateShort(r.createdAt)}</div>
            </div>
          ))}
        </div>
      )}
      <div className="card pad" style={{ marginTop: 18 }}>
        <h3>History</h3>
        {!interactions.length ? <p className="muted">No interactions yet.</p> : interactions.map((i: any) => (
          <div key={i.id} className="row" style={{ alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
            <Badge value={i.channel} /><div className="grow">{i.notes}<div className="small muted">{i.by} · {dateShort(i.createdAt)}{i.followUpDate && ` · follow up ${dateShort(i.followUpDate)}`}</div></div>
          </div>
        ))}
      </div>
      {drop && (
        <Modal title="Drop this lead" onClose={() => setDrop(false)}>
          <Field label="Reason (required)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not responding, budget too low" /></Field>
          <button className="btn danger block" style={{ marginTop: 12 }} disabled={reason.trim().length < 3} onClick={() => act(async () => { await api.patch(`/api/console/leads/${id}`, { status: "dropped", dropReason: reason }); setDrop(false); }, "Lead dropped")}>Drop lead</button>
        </Modal>
      )}
    </>
  );
}
