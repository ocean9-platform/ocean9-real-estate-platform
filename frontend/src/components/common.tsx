import { useEffect, useRef, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Listing } from "../lib/types";
import { area, cap, label, money, plotSize, tone, TYPE_ICON } from "../lib/format";

export function Spinner() {
  return <div className="spinner" role="progressbar" aria-label="Loading" />;
}

/** Placeholder cards shown while listings load (feels faster than a spinner). */
export function SkeletonGrid({ n = 6 }: { n?: number }) {
  return (
    <div className="grid" role="progressbar" aria-label="Loading listings">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card skel-card">
          <div className="skel ph" />
          <div className="skel ln" style={{ width: "40%" }} />
          <div className="skel ln" style={{ width: "75%" }} />
          <div className="skel ln" style={{ width: "55%", marginBottom: 18 }} />
        </div>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="empty">
      <p className="err">{message}</p>
      {retry && <button className="btn ghost sm" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Badge({ value, text }: { value: string; text?: string }) {
  return <span className={`badge ${tone(value)}`}>{text ?? label(value)}</span>;
}

export function Field({ label: l, error, children, full }: { label: ReactNode; error?: string; children: ReactNode; full?: boolean }) {
  return (
    <div className={`field ${full ? "full" : ""} ${error ? "has-err" : ""}`}>
      <label>{l}</label>
      {error && <span className="field-err-msg">{error}</span>}
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row between" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function VerifiedBadge() {
  return <span className="verified"><span style={{ color: "#10b981", fontSize: "0.9rem" }}>✓</span> 100% Verified</span>;
}

/** Listing card used on home, search and shortlist. */
export function ListingCard({ p, saved, onSave }: { p: Listing; saved?: boolean; onSave?: (id: number) => void }) {
  return (
    <Link to={`/property/${p.id}`} className="card lcard">
      <div className="photo">
        {p.cover ? <img src={p.cover} alt={p.title} loading="lazy" /> : <div style={{ height: "100%", background: "linear-gradient(135deg,#cfd8dc,#eceff1)" }} />}
        <VerifiedBadge />
        <span className="ptag">{TYPE_ICON[p.type] ?? "🏡"} {cap(p.type)}</span>
        {onSave && (
          <button
            className={`save ${saved ? "on" : ""}`}
            aria-label={saved ? "Remove from shortlist" : "Save to shortlist"}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSave(p.id);
            }}
          >
            {saved ? "♥" : "♡"}
          </button>
        )}
      </div>
      <div className="body">
        <div className="price">
          {money(p.price)} {p.pricePerSqft ? <small>· ₹{p.pricePerSqft.toLocaleString("en-IN")}/sq ft</small> : null}
        </div>
        <div className="title">{p.title}</div>
        <div className="loc">📍 {p.locality ? `${p.locality}, ` : ""}{p.city}</div>
        <div className="pills">
          <span className="pill">{area(p.area)}</span>
          {plotSize(p.widthFt, p.lengthFt) && <span className="pill">{plotSize(p.widthFt, p.lengthFt)}</span>}
          {p.facing && <span className="pill">{p.facing} facing</span>}
          {p.khata && <span className="pill">{p.khata}</span>}
          {p.approval && <span className="pill">{p.approval}</span>}
        </div>
      </div>
    </Link>
  );
}

/** Pin colour per property type (also used by the legend). */
const PIN: Record<string, string> = { plot: "#0b5d6b", house: "#e8a33d", flat: "#2468b0", farm_land: "#2e8b57", commercial: "#7c5cd8", industrial: "#5d7177" };
const FT = 0.3048; // metres per foot

/** Escapes text before it goes into a map popup (popups are built as HTML strings). */
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The plot as a rectangle on the ground, centred on its pin. Width runs east to west, length north to south. */
function plotBounds(p: Listing): L.LatLngBounds | null {
  if (p.lat == null || p.lng == null || !p.widthFt || !p.lengthFt) return null;
  const dLat = (p.lengthFt * FT) / 2 / 111_320;
  const dLng = (p.widthFt * FT) / 2 / (111_320 * Math.cos((p.lat * Math.PI) / 180));
  return L.latLngBounds([p.lat - dLat, p.lng - dLng], [p.lat + dLat, p.lng + dLng]);
}

const edgeLabel = (at: L.LatLngExpression, text: string) =>
  L.marker(at, { interactive: false, icon: L.divIcon({ className: "o9-edge", html: `<span>${esc(text)}</span>`, iconSize: [0, 0] }) });

/**
 * Leaflet map: street and satellite views, coloured pins with price, a photo card on click,
 * and the plot drawn to scale (with its width and length) when it is selected or zoomed in.
 * `single` is for one listing (the property page).
 */
export function ListingMap({ items, height, single, satellite }: { items: Listing[]; height?: number; single?: boolean; satellite?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pins = useRef<L.LayerGroup | null>(null);
  const shapes = useRef<L.LayerGroup | null>(null);
  const selected = useRef<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const nav = useNavigate();
  const navRef = useRef(nav);
  navRef.current = nav;

  /** Redraws the plot outlines: the selected one, every one when zoomed in close, or the only one on the property page. */
  const drawShapes = () => {
    const m = map.current, g = shapes.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const p of itemsRef.current) {
      const b = plotBounds(p);
      if (!b || !(single || p.id === selected.current || m.getZoom() >= 18)) continue;
      L.rectangle(b, { color: "#e8a33d", weight: 2, fillColor: "#e8a33d", fillOpacity: 0.28, interactive: false }).addTo(g);
      edgeLabel([b.getNorth(), b.getCenter().lng], `${p.widthFt} ft`).addTo(g);
      edgeLabel([b.getCenter().lat, b.getEast()], `${p.lengthFt} ft`).addTo(g);
    }
  };

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false, maxZoom: 20 }).setView([12.2958, 76.6394], 12);
    const streets = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap contributors © CARTO", subdomains: "abcd", maxZoom: 20,
    });
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Imagery © Esri", maxNativeZoom: 18, maxZoom: 20,
    });
    (satellite ? sat : streets).addTo(m);
    L.control.layers({ Map: streets, Satellite: sat }, undefined, { position: "topright", collapsed: false }).addTo(m);
    pins.current = L.layerGroup().addTo(m);
    shapes.current = L.layerGroup().addTo(m);

    // Scroll to zoom only after the map has been clicked, so the page still scrolls normally
    m.on("click", () => m.scrollWheelZoom.enable());
    m.on("mouseout", () => m.scrollWheelZoom.disable());
    m.on("zoomend", drawShapes);
    m.on("popupclose", () => { selected.current = null; drawShapes(); });
    m.on("popupopen", (e) => {
      const root = e.popup.getElement();
      const id = Number(root?.querySelector<HTMLElement>("[data-id]")?.dataset.id);
      selected.current = id || null;
      drawShapes();
      // Go to the property page without reloading the website
      root?.querySelectorAll<HTMLAnchorElement>("a[data-go]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); navRef.current(a.getAttribute("href")!); }));
      root?.querySelector("button[data-zoom]")?.addEventListener("click", () => {
        const p = itemsRef.current.find((x) => x.id === id);
        const b = p && plotBounds(p);
        if (b) m.flyToBounds(b.pad(1.2), { maxZoom: 20, duration: 0.8 });
      });
    });

    if (!single) {
      const legend = new L.Control({ position: "bottomleft" });
      legend.onAdd = () => {
        const d = L.DomUtil.create("div", "o9-legend");
        d.innerHTML = Object.entries(PIN).map(([t, c]) => `<span><i style="background:${c}"></i>${esc(cap(t))}</span>`).join("");
        return d;
      };
      legend.addTo(m);
    }
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current, g = pins.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: [number, number][] = [];
    for (const p of items) {
      if (p.lat == null || p.lng == null) continue;
      pts.push([p.lat, p.lng]);
      const color = PIN[p.type] ?? PIN.plot;
      const icon = L.divIcon({
        className: "o9-pin-wrap",
        html: `<div class="o9-pin" style="--c:${color}"><span>${TYPE_ICON[p.type] ?? "🏡"}</span><b>${esc(money(p.price))}</b></div>`,
        iconSize: [0, 0],
      });
      const size = plotSize(p.widthFt, p.lengthFt);
      const photo = p.cover ? `<a data-go href="/property/${p.id}" class="mp-img"><img src="${esc(p.cover)}" alt="" /></a>` : "";
      const html = `<div class="mp" data-id="${p.id}">${photo}<div class="mp-b">
          <b>${esc(p.title)}</b>
          <div class="mp-price">${esc(money(p.price))}${p.pricePerSqft ? ` <small>₹${p.pricePerSqft.toLocaleString("en-IN")}/sq ft</small>` : ""}</div>
          <div class="mp-meta">📍 ${esc(p.locality ?? p.city)}</div>
          <div class="mp-chips"><span>${esc(area(p.area))}</span>${size ? `<span>${esc(size)}</span>` : ""}${p.facing ? `<span>${esc(p.facing)} facing</span>` : ""}</div>
          <div class="mp-act"><a data-go href="/property/${p.id}" class="mp-link">View details →</a>${plotBounds(p) ? `<button type="button" data-zoom>Zoom to plot</button>` : ""}</div>
        </div></div>`;
      L.marker([p.lat, p.lng], { icon, riseOnHover: true }).bindPopup(html, { minWidth: 250, maxWidth: 270, className: "o9-popup" }).addTo(g);
    }
    if (single && pts.length) m.setView(pts[0], 18);
    else if (pts.length) m.fitBounds(pts, { padding: [40, 40], maxZoom: 14 });
    drawShapes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  return <div ref={el} className="map" style={height ? { height } : undefined} role="region" aria-label="Map of listings" />;
}
