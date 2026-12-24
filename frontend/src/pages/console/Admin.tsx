import { useState } from "react";
import { api, ApiError, openProtected, postCsv } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { useAuth } from "../../lib/auth";
import { dateShort, label } from "../../lib/format";
import { Badge, ErrorBox, Field, Modal, Spinner } from "../../components/common";

const ROLES = ["crm", "agent", "legal", "media", "management", "admin", "buyer", "seller", "broker", "developer"];

interface ImportReport { dryRun: boolean; committed: boolean; total: number; created: number; skipped: number; errorCount: number; ignoredColumns: string[]; rows: { row: number; ref: string; status: "create" | "skip" | "error"; title?: string; messages: string[] }[] }

/** Admin only: load many properties from a CSV file. Preview first, then import. */
function ImportTab() {
  const { toast } = useUi();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (dryRun: boolean) => {
    if (csv === null) return;
    setBusy(true);
    try {
      const r = await postCsv<ImportReport>(`/api/console/admin/import/properties?dryRun=${dryRun ? 1 : 0}`, csv);
      setReport(r);
      if (!dryRun && r.committed) { toast(`${r.created} properties imported`, "ok"); setCsv(null); setFileName(""); }
      else if (!dryRun) toast("Nothing was imported. Fix the rows marked as errors.", "error");
    } catch (e) { toast((e as ApiError).message, "error"); }
    finally { setBusy(false); }
  };
  const chosen = async (file: File | undefined) => {
    setReport(null);
    if (!file) return;
    setFileName(file.name);
    setCsv(await file.text());
  };
  const canImport = !!report && report.dryRun && report.errorCount === 0 && report.created > 0;
  return (
    <div className="card pad">
      <h3>Import properties from a CSV file</h3>
      <p className="small muted">Fill the template in Excel or Google Sheets, save as CSV, choose it here and preview. Nothing is saved until you press Import, and if any row has an error nothing is saved at all.
        Imported properties start as <b>Submitted</b>, with the verification tasks created, under Properties. Cities and localities must already exist under Masters. Photos and documents are added per property afterwards.</p>
      <div className="row wrap" style={{ marginTop: 10 }}>
        <button className="btn ghost" onClick={() => openProtected("/api/console/admin/import/properties/template", "ocean9-property-import-template.csv").catch((e) => toast((e as ApiError).message, "error"))}>Download template</button>
        <input className="input" type="file" accept=".csv,text/csv" style={{ maxWidth: 320 }} onChange={(e) => chosen(e.target.files?.[0])} />
        <button className="btn" disabled={csv === null || busy} onClick={() => send(true)}>{busy ? "Working..." : "Preview"}</button>
        <button className="btn" disabled={!canImport || busy} onClick={() => send(false)}>Import {canImport ? report!.created : ""}</button>
      </div>
      {fileName && <p className="small muted">File: {fileName}</p>}
      {report && (
        <>
          <p style={{ marginTop: 12 }}>
            <b>{report.total}</b> rows: <b>{report.created}</b> {report.dryRun ? "to create" : report.committed ? "created" : "not created"}, <b>{report.skipped}</b> already imported, <b style={{ color: report.errorCount ? "var(--danger, #b42318)" : undefined }}>{report.errorCount}</b> with errors.
            {report.ignoredColumns.length > 0 && <span className="muted small"> Ignored columns: {report.ignoredColumns.join(", ")}.</span>}
          </p>
          <div className="table-wrap" style={{ maxHeight: 360, overflow: "auto" }}>
            <table className="t"><thead><tr><th>Row</th><th>Reference</th><th>Result</th><th>Notes</th></tr></thead>
              <tbody>{report.rows.map((r) => (
                <tr key={r.row}><td>{r.row}</td><td>{r.ref || "-"}</td>
                  <td><Badge value={r.status === "error" ? "dropped" : r.status === "skip" ? "submitted" : "approved"} text={r.status === "create" ? (report.dryRun ? "Will create" : "Created") : r.status === "skip" ? "Skipped" : "Error"} /></td>
                  <td className="small">{r.messages.length ? r.messages.join("; ") : r.title}</td></tr>))}
              </tbody></table>
          </div>
        </>
      )}
    </div>
  );
}

/** Users, roles, masters, audit log (AD-1, AD-2, WF-8). */
export default function Admin() {
  const { user } = useAuth();
  const { toast } = useUi();
  const isAdmin = user!.role === "admin";
  const [tab, setTab] = useState("users");
  const users = useLoad(() => api.get<any[]>("/api/console/admin/users"), []);
  const masters = useLoad(() => api.get<any>("/api/console/admin/masters"), []);
  const audit = useLoad(() => (tab === "audit" ? api.get<any[]>("/api/console/admin/audit") : Promise.resolve([])), [tab]);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", role: "crm", email: "", phone: "", password: "", cityId: "1" });
  const [loc, setLoc] = useState({ cityId: "1", name: "" });
  const [cl, setCl] = useState({ propertyType: "plot", category: "" });
  const act = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => { try { await fn(); toast(ok, "ok"); after?.(); } catch (e) { const a = e as ApiError; toast(a.fields?.[0] ? `${a.fields[0].field}: ${a.fields[0].message}` : a.message, "error"); } };
  const internal = ["crm", "agent", "legal", "media", "management", "admin"].includes(f.role);

  return (
    <>
      <div className="page-head"><h2 style={{ margin: 0 }}>Admin</h2>{isAdmin && tab === "users" && <button className="btn" onClick={() => setAdding(true)}>+ Add user</button>}</div>
      <div className="tabs-h">{["users", "masters", "checklists", "workflow", ...(isAdmin ? ["import"] : []), "audit"].map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)} style={{ textTransform: "capitalize" }}>{t === "audit" ? "Audit log" : t}</button>)}</div>

      {tab === "users" && (users.loading ? <Spinner /> : users.error ? <ErrorBox message={users.error} retry={users.reload} /> : (
        <div className="card table-wrap"><table className="t"><thead><tr><th>Name</th><th>Login</th><th>Role</th><th>City</th><th>Tier</th><th>Status</th><th></th></tr></thead>
          <tbody>{users.data!.map((u) => (
            <tr key={u.id}><td><b>{u.name}</b></td><td>{u.email ?? u.phone}</td>
              <td>{isAdmin ? <select className="input" style={{ minHeight: 34, padding: "4px 8px" }} value={u.role} onChange={(e) => act(() => api.patch(`/api/console/admin/users/${u.id}`, { role: e.target.value }), "Role updated", users.reload)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select> : <span style={{ textTransform: "capitalize" }}>{u.role}</span>}</td>
              <td>{u.city ?? "All"}</td><td style={{ textTransform: "capitalize" }}>{u.tier}</td><td><Badge value={u.active ? "approved" : "dropped"} text={u.active ? "Active" : "Disabled"} /></td>
              <td>{isAdmin && u.id !== user!.id && <button className="btn ghost sm" onClick={() => act(() => api.patch(`/api/console/admin/users/${u.id}`, { active: !u.active }), u.active ? "Disabled" : "Enabled", users.reload)}>{u.active ? "Disable" : "Enable"}</button>}</td></tr>))}
          </tbody></table></div>
      ))}

      {tab === "masters" && masters.data && (
        <div className="two">
          <div className="card pad"><h3>Cities</h3>{masters.data.cities.map((c: any) => <div key={c.id} className="row between" style={{ padding: "6px 0" }}><span>{c.name}, {c.state}</span><Badge value={c.active ? "approved" : "dropped"} text={c.active ? "Active" : "Off"} /></div>)}
            {isAdmin && <div className="row" style={{ marginTop: 10 }}><input className="input" placeholder="New city name" id="newcity" /><button className="btn" onClick={() => { const el = document.getElementById("newcity") as HTMLInputElement; act(() => api.post("/api/console/admin/cities", { name: el.value }), "City added", () => { el.value = ""; masters.reload(); }); }}>Add</button></div>}</div>
          <div className="card pad"><h3>Localities</h3><div style={{ maxHeight: 280, overflow: "auto" }}>{masters.data.localities.map((l: any) => <div key={l.id} className="row between" style={{ padding: "4px 0" }}><span>{l.name}</span><span className="muted small">{l.city}</span></div>)}</div>
            {isAdmin && <div className="row" style={{ marginTop: 10 }}><select className="input" style={{ width: 130 }} value={loc.cityId} onChange={(e) => setLoc({ ...loc, cityId: e.target.value })}>{masters.data.cities.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><input className="input" placeholder="New locality" value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} /><button className="btn" disabled={loc.name.length < 2} onClick={() => act(() => api.post("/api/console/admin/localities", { cityId: Number(loc.cityId), name: loc.name }), "Locality added", () => { setLoc({ ...loc, name: "" }); masters.reload(); })}>Add</button></div>}</div>
        </div>
      )}

      {tab === "checklists" && masters.data && (
        <div className="card pad"><h3>Document checklist per property type</h3>
          {isAdmin && <div className="row wrap" style={{ marginBottom: 12 }}><select className="input" style={{ width: 160 }} value={cl.propertyType} onChange={(e) => setCl({ ...cl, propertyType: e.target.value })}>{["plot", "house", "flat", "farm_land", "commercial", "industrial"].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select><input className="input" style={{ maxWidth: 320 }} placeholder="Document name" value={cl.category} onChange={(e) => setCl({ ...cl, category: e.target.value })} /><button className="btn" disabled={cl.category.length < 2} onClick={() => act(() => api.post("/api/console/admin/checklists", { ...cl }), "Added", () => { setCl({ ...cl, category: "" }); masters.reload(); })}>Add</button></div>}
          {["plot", "house", "flat", "farm_land", "commercial", "industrial"].map((t) => (
            <div key={t} style={{ marginBottom: 12 }}><b style={{ textTransform: "capitalize" }}>{label(t)}</b>
              <div className="row wrap" style={{ marginTop: 6 }}>{masters.data.checklists.filter((c: any) => c.propertyType === t).map((c: any) => <span key={c.id} className="chip">{c.category}{isAdmin && <button style={{ border: 0, background: "none", cursor: "pointer" }} aria-label="Remove" onClick={() => act(() => api.del(`/api/console/admin/checklists/${c.id}`), "Removed", masters.reload)}>✕</button>}</span>)}</div></div>
          ))}
        </div>
      )}

      {tab === "workflow" && masters.data && (
        <div className="card pad"><h3>Verification workflow (fixed in Phase 1)</h3>
          <div className="table-wrap"><table className="t"><thead><tr><th>Order</th><th>Step</th><th>Owner team</th><th>Deadline</th></tr></thead><tbody>{masters.data.workflow.map((s: any) => <tr key={s.stepKey}><td>{s.position}</td><td>{s.title}</td><td style={{ textTransform: "capitalize" }}>{s.assigneeRole}</td><td>{s.deadlineDays} days</td></tr>)}</tbody></table></div>
          <p className="small muted">Steps with the same order number run in parallel. To change owners or deadlines, edit <code>workflow_steps</code> via the seed file or a new migration.</p></div>
      )}

      {tab === "import" && isAdmin && <ImportTab />}

      {tab === "audit" && (audit.loading ? <Spinner /> : (
        <div className="card table-wrap"><table className="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>{audit.data?.map((a) => <tr key={a.id}><td className="small">{dateShort(a.createdAt)}</td><td>{a.user ?? "System"} <span className="muted small">({a.role})</span></td><td>{a.action}</td><td className="small muted">{a.entity} #{a.entityId} {a.after && String(a.after).slice(0, 80)}</td></tr>)}</tbody></table></div>
      ))}

      {adding && (
        <Modal title="Add user" onClose={() => setAdding(false)}>
          <div className="form-grid">
            <Field label="Name" full><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
            <Field label="City"><select className="input" value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value })}><option value="">All cities</option>{masters.data?.cities.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            {internal ? <><Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field><Field label="Password (min 8)"><input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field></> : <Field label="Mobile" full><input className="input" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "") })} /></Field>}
          </div>
          <button className="btn block" style={{ marginTop: 14 }} onClick={() => act(() => api.post("/api/console/admin/users", { name: f.name, role: f.role, ...(internal ? { email: f.email, password: f.password } : { phone: f.phone }), ...(f.cityId ? { cityId: Number(f.cityId) } : {}) }), "User created", () => { setAdding(false); users.reload(); })}>Create user</button>
        </Modal>
      )}
    </>
  );
}
