import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/useLoad";
import { useUi } from "../../lib/ui";
import { useAuth } from "../../lib/auth";
import { useShortlist } from "../../lib/useShortlist";
import type { Listing } from "../../lib/types";
import { cap, TYPE_ICON } from "../../lib/format";
import { Empty, ErrorBox, ListingCard, ListingMap, SkeletonGrid } from "../../components/common";

const PRICE = [["", "Any budget"], ["2500000", "Up to ₹25 L"], ["5000000", "Up to ₹50 L"], ["10000000", "Up to ₹1 Cr"], ["20000000", "Up to ₹2 Cr"]];
const SIZE = [["", "Any size"], ["1200", "1,200+ sq ft"], ["1800", "1,800+ sq ft"], ["2400", "2,400+ sq ft"], ["43560", "1+ acre"]];
const FILTER_KEYS = ["purpose", "type", "locality", "maxPrice", "minArea", "q"];

export default function Search() {
  const [sp, setSp] = useSearchParams();
  const { meta } = useUi();
  const { user } = useAuth();
  const nav = useNavigate();
  const sl = useShortlist();
  const [view, setView] = useState<"list" | "map">("list");

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    v ? n.set(k, v) : n.delete(k);
    n.delete("page");
    setSp(n, { replace: true });
  };
  const page = Number(sp.get("page") ?? 1);
  const qs = useMemo(() => {
    const n = new URLSearchParams(sp);
    n.set("pageSize", view === "map" ? "50" : "12");
    return n.toString();
  }, [sp, view]);

  const { data, loading, error, reload } = useLoad(() => api.get<{ items: Listing[]; total: number; pageSize: number }>(`/api/public/properties?${qs}`), [qs]);
  const type = sp.get("type");
  const title = `${type ? cap(type) + (type.endsWith("s") ? "" : "s") : "Properties"} in Mysore`;
  const pages = data ? Math.ceil(data.total / data.pageSize) : 1;

  // Removable chips for every active filter, so people can see and undo what they chose
  const chips: [string, string][] = [];
  if (sp.get("purpose")) chips.push(["purpose", sp.get("purpose") === "rent" ? "For rent" : "For sale"]);
  if (type) chips.push(["type", `${TYPE_ICON[type] ?? ""} ${cap(type)}`]);
  if (sp.get("locality")) chips.push(["locality", meta?.localities?.find((l) => String(l.id) === sp.get("locality"))?.name ?? "Locality"]);
  if (sp.get("maxPrice")) chips.push(["maxPrice", PRICE.find(([v]) => v === sp.get("maxPrice"))?.[1] ?? "Budget"]);
  if (sp.get("minArea")) chips.push(["minArea", SIZE.find(([v]) => v === sp.get("minArea"))?.[1] ?? "Size"]);
  if (sp.get("q")) chips.push(["q", `“${sp.get("q")}”`]);
  const clearAll = () => { const n = new URLSearchParams(sp); FILTER_KEYS.forEach((k) => n.delete(k)); n.delete("page"); setSp(n, { replace: true }); };

  return (
    <div className="container section tight">
      <div className="row between wrap" style={{ marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <span className="muted">{data ? `${data.total} verified listings` : "\u00a0"}</span>
        </div>
        <div className="row">
          <select className="input" style={{ width: 170 }} value={sp.get("sort") ?? "newest"} onChange={(e) => set("sort", e.target.value)} aria-label="Sort">
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="area_desc">Largest first</option>
          </select>
          <div className="view-toggle">
            <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>List</button>
            <button className={view === "map" ? "on" : ""} onClick={() => setView("map")}>Map</button>
          </div>
        </div>
      </div>

      <div className="card filters" style={{ marginBottom: 18 }}>
        <select className="input" value={sp.get("purpose") ?? ""} onChange={(e) => set("purpose", e.target.value)} aria-label="Buy or rent">
          <option value="">Buy or rent</option>
          <option value="sale">Buy</option>
          <option value="rent">Rent</option>
        </select>
        <select className="input" value={sp.get("type") ?? ""} onChange={(e) => set("type", e.target.value)} aria-label="Property type">
          <option value="">All types</option>
          {meta?.propertyTypes?.map((t) => <option key={t} value={t}>{cap(t)}</option>)}
        </select>
        <select className="input" value={sp.get("locality") ?? ""} onChange={(e) => set("locality", e.target.value)} aria-label="Locality">
          <option value="">All localities</option>
          {meta?.localities?.filter((l) => l.cityId === 1).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select className="input" value={sp.get("maxPrice") ?? ""} onChange={(e) => set("maxPrice", e.target.value)} aria-label="Budget">
          {PRICE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className="input" value={sp.get("minArea") ?? ""} onChange={(e) => set("minArea", e.target.value)} aria-label="Size">
          {SIZE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input className="input" placeholder="Search…" value={sp.get("q") ?? ""} onChange={(e) => set("q", e.target.value)} aria-label="Search text" />
      </div>

      {chips.length > 0 && (
        <div className="row wrap" style={{ marginBottom: 16, gap: 8 }}>
          {chips.map(([k, text]) => (
            <button key={k} className="chip removable" onClick={() => set(k, "")} aria-label={`Remove filter ${text}`}>{text} <span aria-hidden>✕</span></button>
          ))}
          <button className="btn ghost sm" onClick={clearAll}>Clear all</button>
        </div>
      )}

      {loading ? <SkeletonGrid n={8} /> : error ? <ErrorBox message={error} retry={reload} /> : !data?.items.length ? (
        <Empty>
          <div style={{ fontSize: "2.4rem" }}>🔎</div>
          <h3>No verified listings match these filters</h3>
          <p>Try removing a filter, or tell us what you want and our team will find it for you.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            {chips.length > 0 && <button className="btn ghost" onClick={clearAll}>Clear filters</button>}
            <button className="btn" onClick={() => nav("/requirement")}>Tell us what you want</button>
          </div>
        </Empty>
      ) : view === "map" ? (
        <ListingMap items={data.items} />
      ) : (
        <>
          <div className="grid">
            {data.items.map((p) => <ListingCard key={p.id} p={p} saved={sl.has(p.id)} onSave={user ? sl.toggle : () => nav("/login")} />)}
          </div>
          {pages > 1 && (
            <div className="row" style={{ justifyContent: "center", marginTop: 24 }}>
              <button className="btn ghost sm" disabled={page <= 1} onClick={() => { const n = new URLSearchParams(sp); n.set("page", String(page - 1)); setSp(n); }}>← Previous</button>
              <span className="muted">Page {page} of {pages}</span>
              <button className="btn ghost sm" disabled={page >= pages} onClick={() => { const n = new URLSearchParams(sp); n.set("page", String(page + 1)); setSp(n); }}>Next →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
