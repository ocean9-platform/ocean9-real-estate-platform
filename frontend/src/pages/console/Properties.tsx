import { useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, ApiError, openProtected } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { useAuth } from "../../lib/auth";
import { area, dateShort, isOverdue, label, money } from "../../lib/format";
import { Badge, Empty, ErrorBox, Field, Modal, Spinner } from "../../components/common";

const STATUSES = ["submitted", "being_verified", "live", "sold", "rented", "withdrawn"];

export function Properties() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const qs = sp.toString();
  const { data, loading, error, reload } = useLoad(() => api.get<any[]>(`/api/console/properties?${qs}`), [qs]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Properties</h2><input className="input" style={{ maxWidth: 260 }} placeholder="Search title or locality" value={sp.get("q") ?? ""} onChange={(e) => set("q", e.target.value)} /></div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={!sp.get("status") ? "on" : ""} onClick={() => set("status", "")}>All</button>
        {STATUSES.map((s) => <button key={s} className={sp.get("status") === s ? "on" : ""} onClick={() => set("status", s)} style={{ textTransform: "capitalize" }}>{label(s)}</button>)}
      </div>
      <div className="card table-wrap">
        {loading ? <Spinner /> : error ? <ErrorBox message={error} retry={reload} /> : !data?.length ? <Empty>No properties.</Empty> : (
          <table className="t"><thead><tr><th>Property</th><th>Type</th><th>Locality</th><th>Price</th><th>Verification</th><th>Status</th></tr></thead>
            <tbody>{data.map((p) => (
              <tr key={p.id} className="click" onClick={() => nav(`/console/properties/${p.id}`)}>
                <td><b>{p.title}</b>{p.companyInvestment ? <span className="badge warn" style={{ marginLeft: 6 }}>Company investment</span> : null}</td>
                <td style={{ textTransform: "capitalize" }}>{label(p.type)}</td><td>{p.locality}</td><td>{money(p.price)}</td>
                <td style={{ minWidth: 120 }}><div className="bar"><i style={{ width: `${(p.tasksDone / Math.max(1, p.tasksTotal)) * 100}%` }} /></div><span className="small muted">{p.tasksDone}/{p.tasksTotal} steps {p.escalations ? <b style={{ color: "var(--bad)" }}>· ⚠ {p.escalations}</b> : null}</span></td>
                <td><Badge value={p.status} /></td>
              </tr>))}
            </tbody></table>
        )}
      </div>
    </>
  );
}

/** Property detail with verification tab (matches the "Properties / [PROPERTY]" design). */
export function PropertyDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useUi();
  const { data: d, loading, error, reload } = useLoad(() => api.get<any>(`/api/console/properties/${id}`), [id]);
  const [tab, setTab] = useState("verification");
  const [complete, setComplete] = useState<any>(null);
  const [findings, setFindings] = useState("");
  const [reassign, setReassign] = useState<any>(null);
  const [comment, setComment] = useState<null | "comment" | "reject" | "approve">(null);
  const [text, setText] = useState("");
  const [opinion, setOpinion] = useState({ summary: "", verdict: "clear" });
  const [cat, setCat] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const mfile = useRef<HTMLInputElement>(null);
  const staff = useLoad(() => api.get<any[]>("/api/console/leads/meta/assignees").catch(() => []), []);
  const log = useLoad(() => (["admin", "management", "legal"].includes(user!.role) ? api.get<any[]>(`/api/console/properties/${id}/access-log`) : Promise.resolve([])), [id, tab]);

  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "Not found"} retry={reload} />;
  const { property: p, tasks, checklist, documents, legalOpinion, media, owners, activity } = d;
  const role = user!.role;
  const isMgr = ["management", "admin"].includes(role);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok, "ok"); reload(); } catch (e) { toast((e as ApiError).message, "error"); } };

  const stepState = (t: any) => (t.status === "done" || t.status === "skipped" ? "done" : t.status === "in_progress" ? "progress" : "locked");
  const flow = [{ title: "Submission", status: "done", sub: "Done" }, ...tasks.filter((t: any) => t.stepKey !== "submission").map((t: any) => ({ title: t.title.split(":")[0], status: stepState(t), sub: label(t.status), t }))];
  const liveStep = { title: "Live", status: p.status === "live" ? "done" : "locked", sub: p.status === "live" ? "Live" : "Locked" };
  const canWorkOn = (t: any) => t.status === "in_progress" && (t.assigneeId === user!.id || t.assigneeRole === role || isMgr);

  return (
    <>
      <div className="page-head">
        <div><Link to="/console/properties" className="small">← Properties</Link><h2 style={{ margin: "4px 0 0" }}>{p.title} <Badge value={p.status} /></h2><span className="muted">{p.locality}, {p.city} · {area(p.area_sqft)} · {money(p.price)}</span></div>
        <div className="row wrap">
          <button className="btn ghost" onClick={() => { setComment("comment"); setText(""); }}>Comment</button>
          {isMgr && p.status !== "live" && <button className="btn danger" onClick={() => { setComment("reject"); setText(""); }}>Send back</button>}
          {isMgr && p.status !== "live" && <button className="btn good" disabled={!d.readyForApproval} title={d.readyForApproval ? "" : "Waits for field visit, legal check and media"} onClick={() => { setComment("approve"); setText(""); }}>Approve</button>}
          {isMgr && p.status === "live" && <button className="btn ghost" onClick={() => act(() => api.post(`/api/console/properties/${id}/status`, { status: "withdrawn" }), "Withdrawn")}>Withdraw</button>}
          {isMgr && <button className="btn ghost" onClick={() => act(() => api.post(`/api/console/properties/${id}/flag-investment`, { flag: !p.company_investment }), "Updated")}>{p.company_investment ? "Remove investment flag" : "Flag for company investment"}</button>}
        </div>
      </div>

      <div className="card pad" style={{ marginBottom: 16 }}>
        <div className="flow">
          {[...flow, liveStep].map((s, i) => <div key={i} className={`st ${s.status}`}>{s.title}<small style={{ textTransform: "capitalize" }}>{s.sub}</small></div>)}
        </div>
        <p className="small muted" style={{ margin: "10px 0 0" }}>Field visit, legal check and media capture run in parallel. Management approval opens only when all three are done.</p>
      </div>

      <div className="tabs-h">
        {["verification", "digilocker", "media", "owners", "activity"].map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)} style={{ textTransform: "capitalize" }}>{t === "owners" ? "Ownership" : t}</button>)}
      </div>

      {tab === "verification" && (
        <div className="stack">
          <div className="card table-wrap">
            <table className="t"><thead><tr><th>Task</th><th>Owner</th><th>Deadline</th><th>Status</th><th></th></tr></thead>
              <tbody>{tasks.filter((t: any) => t.stepKey !== "submission").map((t: any) => (
                <tr key={t.id}>
                  <td><b>{t.title}</b>{t.findings && <div className="small muted" style={{ whiteSpace: "pre-wrap" }}>{t.findings}</div>}</td>
                  <td>{t.assigneeName ?? <span className="muted">{label(t.assigneeRole)} team</span>}</td>
                  <td style={t.status === "in_progress" && isOverdue(t.deadline) ? { color: "var(--bad)", fontWeight: 700 } : undefined}>{dateShort(t.deadline)}{t.escalated ? " ⚠" : ""}</td>
                  <td><Badge value={t.status} /></td>
                  <td className="right">
                    {canWorkOn(t) && t.stepKey !== "management_approval" && <button className="btn sm" onClick={() => { setComplete(t); setFindings(""); }}>Record findings</button>}{" "}
                    {["admin", "management", "crm"].includes(role) && t.status !== "done" && <button className="btn ghost sm" onClick={() => setReassign(t)}>Reassign</button>}
                  </td>
                </tr>))}
              </tbody></table>
          </div>
          <div className="card pad">
            <div className="row between"><h3 style={{ margin: 0 }}>Legal opinion</h3>{legalOpinion && <Badge value={legalOpinion.verdict} />}</div>
            {legalOpinion ? <><p style={{ whiteSpace: "pre-wrap" }}>{legalOpinion.summary}</p><div className="small muted">By {legalOpinion.author} · {dateShort(legalOpinion.updatedAt)}</div></> : <p className="muted">Not written.</p>}
            {["legal", "admin"].includes(role) && (
              <div className="stack" style={{ marginTop: 12 }}>
                <textarea className="input" placeholder="Write or update the legal opinion…" value={opinion.summary} onChange={(e) => setOpinion({ ...opinion, summary: e.target.value })} />
                <div className="row"><select className="input" style={{ width: 240 }} value={opinion.verdict} onChange={(e) => setOpinion({ ...opinion, verdict: e.target.value })}><option value="clear">Clear</option><option value="clear_with_conditions">Clear with conditions</option><option value="not_clear">Not clear</option></select>
                  <button className="btn" disabled={opinion.summary.trim().length < 10} onClick={() => act(async () => { await api.put(`/api/console/properties/${id}/legal-opinion`, opinion); setOpinion({ ...opinion, summary: "" }); }, "Legal opinion saved")}>Save opinion</button></div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "digilocker" && (
        <div className="two">
          <div className="card pad">
            <h3>Document checklist</h3>
            {checklist.map((c: any) => <div key={c.category} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}><span>{c.category}</span><Badge value={c.received ? "received" : "not_started"} text={c.received ? "Received" : "Pending"} /></div>)}
            {["crm", "agent", "legal", "admin", "management"].includes(role) && (
              <div className="stack" style={{ marginTop: 14 }}>
                <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Choose document type…</option>{checklist.map((c: any) => <option key={c.category}>{c.category}</option>)}<option>Other</option></select>
                <input ref={file} type="file" className="input" accept="application/pdf,image/*" />
                <button className="btn" disabled={!cat} onClick={() => act(async () => {
                  const f = file.current?.files?.[0]; if (!f) throw new ApiError(400, "Choose a file");
                  const fd = new FormData(); fd.append("category", cat); fd.append("file", f);
                  await api.upload(`/api/console/properties/${id}/documents`, fd); if (file.current) file.current.value = "";
                }, "Document uploaded")}>Upload to vault</button>
              </div>
            )}
          </div>
          <div className="card pad">
            <h3>In the vault</h3>
            {!documents.length ? <p className="muted">Nothing uploaded.</p> : documents.map((x: any) => (
              <div key={x.id} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                <div><b>{x.category}</b> <span className="small muted">v{x.version}</span><div className="small muted">{x.uploadedBy} · {dateShort(x.createdAt)}</div></div>
                <button className="btn ghost sm" onClick={() => openProtected(`/api/console/properties/documents/${x.id}/download`, x.name).catch((e) => toast(e.message, "error"))}>Open</button>
              </div>))}
            <h3 style={{ marginTop: 18 }}>Access log</h3>
            {!log.data?.length ? <p className="muted small">No document has been opened yet.</p> : log.data.map((l: any) => <div key={l.id} className="small" style={{ padding: "4px 0" }}><b>{l.user}</b> ({l.role}) opened {l.category} · {dateShort(l.createdAt)}</div>)}
          </div>
        </div>
      )}

      {tab === "media" && (
        <div className="card pad">
          {["media", "agent", "admin", "management"].includes(role) && (
            <div className="row wrap" style={{ marginBottom: 14 }}>
              <input ref={mfile} type="file" className="input" style={{ maxWidth: 360 }} accept="image/jpeg,image/png,image/webp,video/mp4" />
              <button className="btn" onClick={() => act(async () => { const f = mfile.current?.files?.[0]; if (!f) throw new ApiError(400, "Choose a photo or video"); const fd = new FormData(); fd.append("file", f); await api.upload(`/api/console/properties/${id}/media`, fd); if (mfile.current) mfile.current.value = ""; }, "Uploaded")}>Upload photo / video</button>
            </div>
          )}
          {!media.length ? <Empty>No photos yet.</Empty> : <div className="grid">{media.map((m: any) => <div key={m.id} className="card" style={{ overflow: "hidden" }}>{m.type === "video" ? <video src={m.url} controls style={{ width: "100%" }} /> : <img src={m.url} alt="" style={{ aspectRatio: "4/3", objectFit: "cover", width: "100%" }} />}<div className="row between" style={{ padding: 8 }}><span className="small">{m.isCover ? "Cover" : m.type}</span>{["media", "admin", "management"].includes(role) && <button className="btn ghost sm" onClick={() => act(() => api.del(`/api/console/properties/${id}/media/${m.id}`), "Removed")}>Remove</button>}</div></div>)}</div>}
        </div>
      )}

      {tab === "owners" && (
        <div className="card pad"><h3>Ownership history</h3>
          {owners.map((o: any) => <div key={o.id} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}><Link to={`/console/customers/${o.customerId}`}>{o.name}</Link><span><Badge value="info" text={label(o.relationship)} /> <span className="small muted">{dateShort(o.fromDate)}{o.toDate && ` → ${dateShort(o.toDate)}`}</span></span></div>)}
        </div>
      )}

      {tab === "activity" && (
        <div className="card pad"><h3>Activity</h3>
          {!activity.length ? <p className="muted">No activity yet.</p> : activity.map((a: any) => <div key={a.id} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}><span><b>{a.user ?? "System"}</b> {label(a.action.replace(".", " "))}{a.after && <span className="small muted"> · {String(a.after).slice(0, 90)}</span>}</span><span className="small muted">{dateShort(a.createdAt)}</span></div>)}
        </div>
      )}

      {complete && (
        <Modal title={complete.title} onClose={() => setComplete(null)}>
          <Field label="Findings"><textarea className="input" value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="What did you find? Be specific." /></Field>
          <button className="btn good block" style={{ marginTop: 12 }} disabled={findings.trim().length < 3} onClick={() => act(async () => { await api.post(`/api/console/tasks/${complete.id}/complete`, { findings }); setComplete(null); }, "Task done. The next step has opened.")}>Mark done</button>
        </Modal>
      )}
      {reassign && (
        <Modal title="Reassign task" onClose={() => setReassign(null)}>
          <Field label="Assign to"><select className="input" defaultValue="" onChange={(e) => e.target.value && act(async () => { await api.post(`/api/console/tasks/${reassign.id}/reassign`, { assigneeId: Number(e.target.value) }); setReassign(null); }, "Reassigned")}><option value="">Choose person…</option>{staff.data?.filter((u) => u.role === reassign.assigneeRole).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
        </Modal>
      )}
      {comment && (
        <Modal title={comment === "approve" ? "Approve and go live" : comment === "reject" ? "Send back for changes" : "Add a comment"} onClose={() => setComment(null)}>
          <Field label={comment === "reject" ? "What needs fixing? (required)" : "Comment"}><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <button className={`btn block ${comment === "approve" ? "good" : comment === "reject" ? "danger" : ""}`} style={{ marginTop: 12 }} disabled={comment !== "approve" && text.trim().length < 3}
            onClick={() => act(async () => {
              if (comment === "approve") await api.post(`/api/console/properties/${id}/approve`, { comment: text || undefined });
              else if (comment === "reject") await api.post(`/api/console/properties/${id}/reject`, { comment: text });
              else await api.post(`/api/console/properties/${id}/comment`, { comment: text });
              setComment(null);
            }, comment === "approve" ? "Approved. The property is now live." : "Done")}>
            {comment === "approve" ? "Approve" : comment === "reject" ? "Send back" : "Post comment"}</button>
        </Modal>
      )}
    </>
  );
}
