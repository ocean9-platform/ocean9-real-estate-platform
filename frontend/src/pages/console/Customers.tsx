import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { dateShort, label } from "../../lib/format";
import { Badge, Empty, ErrorBox, Spinner } from "../../components/common";

export function Customers() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>(`/api/console/customers?q=${encodeURIComponent(q)}`), [q]);
  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Customers</h2><input className="input" style={{ maxWidth: 280 }} placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="card table-wrap">
        {loading ? <Spinner /> : error ? <ErrorBox message={error} retry={reload} /> : !data?.length ? <Empty>No customers found.</Empty> : (
          <table className="t"><thead><tr><th>Customer</th><th>City</th><th>Properties</th><th>Deals</th><th>Vetting</th></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id} className="click" onClick={() => nav(`/console/customers/${c.id}`)}>
                <td><b>{c.name}</b><div className="small muted">{c.phone ?? c.email}</div></td><td>{c.city}</td><td>{c.properties}</td><td>{c.deals}</td>
                <td><Badge value={c.vettingScore === 3 ? "done" : c.vettingScore ? "in_progress" : "not_started"} text={`${c.vettingScore}/3`} /></td>
              </tr>))}
            </tbody></table>
        )}
      </div>
    </>
  );
}

/** Customer timeline (CU-3) + buyer vetting checklist (AC-5). */
export function CustomerDetail() {
  const { id } = useParams();
  const { toast } = useUi();
  const { data, loading, error, reload } = useLoad(() => api.get<any>(`/api/console/customers/${id}`), [id]);
  const [note, setNote] = useState("");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Not found"} retry={reload} />;
  const { customer: c, relationships, leads, interactions, deals } = data;
  const vet = { identity: !!c.vetting_identity, seriousness: !!c.vetting_seriousness, financial: !!c.vetting_financial };
  const toggle = async (k: keyof typeof vet) => {
    try { await api.patch(`/api/console/customers/${id}/vetting`, { ...vet, [k]: !vet[k] }); reload(); } catch (e) { toast((e as ApiError).message, "error"); }
  };
  const addNote = async () => {
    try { await api.post(`/api/console/customers/${id}/interactions`, { channel: "note", notes: note }); setNote(""); reload(); } catch (e) { toast((e as ApiError).message, "error"); }
  };
  return (
    <>
      <div className="page-head"><div><Link to="/console/customers" className="small">← Customers</Link><h2 style={{ margin: "4px 0 0" }}>{c.name}</h2><span className="muted">{c.phone} {c.email && `· ${c.email}`} · {c.city}</span></div></div>
      <div className="two">
        <div className="card pad">
          <h3>Buyer vetting checklist</h3>
          <p className="small muted">All three checks must be ticked before documents are released to this buyer.</p>
          {([["identity", "Identity verified"], ["seriousness", "Seriousness confirmed"], ["financial", "Financial ability confirmed"]] as const).map(([k, l]) => (
            <label key={k} className="row" style={{ padding: "8px 0" }}><input type="checkbox" checked={vet[k]} onChange={() => toggle(k)} style={{ width: 20, height: 20 }} /> {l}</label>
          ))}
        </div>
        <div className="card pad">
          <h3>Relationship to properties</h3>
          {!relationships.length ? <p className="muted">None yet.</p> : relationships.map((r: any) => (
            <div key={r.id} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <Link to={`/console/properties/${r.propertyId}`}>{r.title}</Link><span><Badge value="info" text={label(r.relationship)} /> <span className="small muted">{dateShort(r.fromDate)}{r.toDate && ` → ${dateShort(r.toDate)}`}</span></span>
            </div>
          ))}
        </div>
        <div className="card pad">
          <h3>Deals</h3>
          {!deals.length ? <p className="muted">No deals.</p> : deals.map((d: any) => <div key={d.id} className="row between" style={{ padding: "6px 0" }}><Link to={`/console/deals/${d.id}`}>{d.title}</Link><Badge value={d.stage} /></div>)}
          <h3 style={{ marginTop: 16 }}>Leads</h3>
          {!leads.length ? <p className="muted">No leads.</p> : leads.map((l: any) => <div key={l.id} className="row between" style={{ padding: "6px 0" }}><Link to={`/console/leads/${l.id}`}>Lead #{l.id} · {l.source}</Link><Badge value={l.status} /></div>)}
        </div>
        <div className="card pad">
          <h3>Timeline</h3>
          <div className="row" style={{ marginBottom: 10 }}><input className="input" placeholder="Add a note…" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn" disabled={!note.trim()} onClick={addNote}>Add</button></div>
          {interactions.map((i: any) => <div key={i.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}><Badge value={i.channel} /> {i.notes}<div className="small muted">{i.by} · {dateShort(i.createdAt)}{i.property && ` · ${i.property}`}</div></div>)}
        </div>
      </div>
    </>
  );
}
