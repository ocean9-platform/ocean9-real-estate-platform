import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { dateShort, label, rupees } from "../../lib/format";
import { Badge, ErrorBox, Spinner } from "../../components/common";

function Bars({ rows, k, v, link }: { rows: any[]; k: string; v: string; link?: (r: any) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[v]));
  return (
    <div className="stack" style={{ gap: 10 }}>
      {rows.map((r) => (
        <div key={r[k]}>
          <div className="row between small"><span style={{ textTransform: "capitalize" }}>{link ? <Link to={link(r)}>{label(r[k])}</Link> : label(r[k])}</span><b>{r[v]}</b></div>
          <div className="bar"><i style={{ width: `${(r[v] / max) * 100}%` }} /></div>
        </div>
      ))}
      {!rows.length && <span className="muted small">No data yet</span>}
    </div>
  );
}

/** Management dashboard (MG-1, RP-1..RP-4). */
export default function Dashboard() {
  const { data: d, loading, error, reload } = useLoad(() => api.get<any>("/api/console/dashboard"), []);
  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "No data"} retry={reload} />;
  const t = d.totals;
  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Dashboard</h2><button className="btn ghost sm" onClick={reload}>Refresh</button></div>
      <div className="stats">
        <div className="card stat"><b>{t.liveListings}</b><span>Live listings</span></div>
        <div className="card stat"><b>{t.openLeads}</b><span>Open leads</span></div>
        <div className="card stat"><b>{t.followUpsDue}</b><span>Follow-ups due</span></div>
        <div className="card stat"><b>{t.activeDeals}</b><span>Active deals</span></div>
        <div className="card stat"><b>{rupees(t.tokenHeld)}</b><span>Token money held</span></div>
      </div>

      <div className="two">
        <div className="card pad"><h3>Lead pipeline</h3><Bars rows={d.leadPipeline} k="status" v="n" link={(r) => `/console/leads?status=${r.status}`} /></div>
        <div className="card pad"><h3>Listing pipeline</h3><Bars rows={d.listingPipeline} k="status" v="n" link={(r) => `/console/properties?status=${r.status}`} /></div>
        <div className="card pad"><h3>Lead sources and conversion</h3>
          <div className="table-wrap"><table className="t"><thead><tr><th>Source</th><th>Leads</th><th>Converted</th></tr></thead>
            <tbody>{d.leadSources.map((s: any) => <tr key={s.source}><td style={{ textTransform: "capitalize" }}>{s.source}</td><td>{s.n}</td><td>{s.converted ?? 0}</td></tr>)}</tbody></table></div>
        </div>
        <div className="card pad"><h3>Deals by stage</h3><Bars rows={d.dealStages} k="stage" v="n" /></div>

        <div className="card pad">
          <h3>⚠ Stuck tasks <span className="badge bad">{d.stuck.length}</span></h3>
          {!d.stuck.length ? <p className="muted small">Nothing is overdue.</p> : (
            <div className="table-wrap"><table className="t"><thead><tr><th>Task</th><th>Owner</th><th>Due</th></tr></thead>
              <tbody>{d.stuck.map((s: any) => <tr key={s.id}><td><Link to={`/console/properties/${s.propertyId}`}>{s.title}</Link><div className="small muted">{s.propertyTitle}</div></td><td>{s.assigneeName ?? label(s.assigneeRole)}</td><td>{dateShort(s.deadline)}</td></tr>)}</tbody></table></div>
          )}
        </div>
        <div className="card pad">
          <h3>Approval queue <span className="badge warn">{d.approvalQueue.length}</span></h3>
          {!d.approvalQueue.length ? <p className="muted small">No properties are waiting for approval.</p> : d.approvalQueue.map((p: any) => (
            <Link key={p.id} to={`/console/properties/${p.id}`} className="row between card" style={{ padding: 10, marginBottom: 8, color: "inherit" }}><b>{p.title}</b><span className="btn sm">Review</span></Link>
          ))}
        </div>

        <div className="card pad"><h3>Team performance</h3>
          <div className="table-wrap"><table className="t"><thead><tr><th>Person</th><th>Role</th><th>Open</th><th>Done</th><th>Avg days</th></tr></thead>
            <tbody>{d.team.map((m: any) => <tr key={m.id}><td>{m.name}</td><td style={{ textTransform: "capitalize" }}>{m.role}</td><td>{m.open ?? 0}</td><td>{m.done ?? 0}</td><td>{m.avgDays ?? "-"}</td></tr>)}</tbody></table></div>
        </div>
        <div className="card pad"><h3>Recent activity</h3>
          <div className="stack" style={{ gap: 8 }}>{d.recentActivity.map((a: any) => (
            <div key={a.id} className="row between small"><span><b>{a.user ?? "System"}</b> · {label(a.action.replace(".", " "))}</span><span className="muted">{dateShort(a.createdAt)}</span></div>
          ))}</div>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 14 }}>Legend: <Badge value="in_progress" text="in progress" /> tasks past their deadline are escalated automatically.</p>
    </>
  );
}
