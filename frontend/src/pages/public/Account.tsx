import { Link, Navigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useLoad } from "../../lib/useLoad";
import { useShortlist } from "../../lib/useShortlist";
import { cap, dateShort, money } from "../../lib/format";
import { Badge, Empty, ListingCard, Spinner } from "../../components/common";
import type { Listing } from "../../lib/types";

export function Shortlist() {
  const { user } = useAuth();
  const sl = useShortlist();
  const { data, loading, reload } = useLoad(() => (user ? api.get<Listing[]>("/api/account/shortlist") : Promise.resolve([] as Listing[])), [user?.id]);
  if (!user) return <Navigate to="/login" state={{ from: "/shortlist" }} replace />;
  return (
    <div className="container section tight">
      <h2>Your shortlist</h2>
      {loading ? <Spinner /> : !data?.length ? <Empty><p>You haven’t saved any listings yet.</p><Link className="btn" to="/search">Browse verified listings</Link></Empty> : (
        <div className="grid">{data.map((p) => <ListingCard key={p.id} p={p} saved onSave={async (id) => { await sl.toggle(id); reload(); }} />)}</div>
      )}
    </div>
  );
}

export function Account() {
  const { user, logout } = useAuth();
  const enq = useLoad(() => (user ? api.get<any[]>("/api/account/enquiries") : Promise.resolve([])), [user?.id]);
  const mine = useLoad(() => (user ? api.get<any[]>("/api/account/my-properties") : Promise.resolve([])), [user?.id]);
  const reqs = useLoad(() => (user ? api.get<any[]>("/api/account/requirements") : Promise.resolve([])), [user?.id]);
  if (!user) return <Navigate to="/login" state={{ from: "/account" }} replace />;
  return (
    <div className="container section tight">
      <div className="row between wrap" style={{ marginBottom: 14 }}>
        <div><h2 style={{ margin: 0 }}>Hello, {user.name}</h2><span className="muted">{user.phone && `+91 ${user.phone}`} · <span style={{ textTransform: "capitalize" }}>{user.role}</span> · {user.tier} tier</span></div>
        <button className="btn ghost sm" onClick={logout}>Sign out</button>
      </div>
      <div className="two">
        <div className="card pad">
          <h3>My enquiries</h3>
          {enq.loading ? <Spinner /> : !enq.data?.length ? <p className="muted">No enquiries yet. Tap “I’m interested” on a listing.</p> : (
            <div className="stack">{enq.data.map((e) => (
              <Link key={e.id} to={`/property/${e.propertyId}`} className="row card" style={{ padding: 10, color: "inherit" }}>
                {e.cover && <img src={e.cover} alt="" style={{ width: 70, height: 56, objectFit: "cover", borderRadius: 8 }} />}
                <div className="grow"><b>{e.title}</b><div className="small muted">{money(e.price)} · {dateShort(e.createdAt)}</div></div>
                <div className="right">{e.stage && <Badge value={e.stage} />}<div className="small muted">{e.documentsUnlocked ? "🔓 Documents unlocked" : "🔒 Documents locked"}</div></div>
              </Link>
            ))}</div>
          )}
        </div>
        <div className="card pad">
          <h3>My properties</h3>
          {mine.loading ? <Spinner /> : !mine.data?.length ? <p className="muted">You haven’t posted a property. <Link to="/post">Post your property</Link></p> : (
            <div className="stack">{mine.data.map((p) => (
              <div key={p.id} className="row between card" style={{ padding: 12 }}>
                <div><b>{p.title}</b><div className="small muted">{money(p.price)} · {dateShort(p.createdAt)}</div></div>
                <Badge value={p.status} />
              </div>
            ))}</div>
          )}
          <Link className="btn ghost sm" to="/post" style={{ marginTop: 12 }}>+ Post another</Link>
        </div>
      </div>
      <div className="card pad" style={{ marginTop: 18 }}>
        <h3>My requirements</h3>
        {reqs.loading ? <Spinner /> : !reqs.data?.length ? <p className="muted">Nothing yet. <Link to="/requirement">Tell us what you want</Link></p> : (
          <div className="stack">{reqs.data.map((r) => (
            <div key={r.id} className="card" style={{ padding: 12 }}>
              <b>{cap((r.propertyType ?? "any").replace("_", " "))} for {r.purpose}{r.locality && ` in ${r.locality}`}</b>
              <div className="small muted">
                {r.budgetMax ? `Up to ${money(r.budgetMax)}` : "Any budget"}{r.areaMin ? ` · ${r.areaMin} sq ft or more` : ""} · {dateShort(r.createdAt)}
              </div>
              {r.notes && <div className="small">{r.notes}</div>}
            </div>
          ))}</div>
        )}
      </div>

    </div>
  );
}

const LEGAL: Record<string, [string, string[]]> = {
  terms: ["Terms of use", [
    "DRAFT: replace this text with the final Terms of Use reviewed by your lawyer before public launch.",
    "Ocean@9 verifies listings through a field assessment, legal opinion and management approval, but a buyer should still read the legal opinion and documents before paying any money.",
    "Token advances are refundable subject to the retention rule agreed in writing for each deal.",
  ]],
  privacy: ["Privacy policy", [
    "DRAFT: replace this text with the final Privacy Policy reviewed by your lawyer (India's Digital Personal Data Protection Act and RERA obligations) before public launch.",
    "We collect only what we need: your name, mobile number, property details and documents you upload. We keep a record of your consent.",
    "Property documents are stored privately and shown only to staff and to buyers who have been verified and unlocked for that property. Every access is logged.",
  ]],
};
export function Legal() {
  const { page } = useParams();
  const [title, paras] = LEGAL[page ?? "terms"] ?? LEGAL.terms;
  return <div className="container section tight" style={{ maxWidth: 760 }}><h1>{title}</h1>{paras.map((p, i) => <p key={i}>{p}</p>)}</div>;
}
