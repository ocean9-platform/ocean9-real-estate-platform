import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { startTestDb } from "./testDb.js";

/**
 * End-to-end test of the Phase 1 "Done when" scenario from the requirements:
 * lead -> property submitted -> verified through every step -> live -> buyer enquires -> token -> documents unlocked.
 * Runs against a throw-away PostgreSQL (embedded locally, or TEST_DATABASE_URL in CI).
 */
process.env.OTP_DEV_MODE = "true";
process.env.NODE_ENV = "test";

let server: Server;
let stopDb: () => Promise<void>;
let base = "";

async function api(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? "GET",
    headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json: json as any };
}

async function staffLogin(email: string) {
  const r = await api("/api/auth/login", { method: "POST", body: { email, password: "Ocean@9demo" } });
  assert.equal(r.status, 200, `login ${email}`);
  return r.json.token as string;
}

async function otpLogin(phone: string, extra: object = {}) {
  const o = await api("/api/auth/otp/request", { method: "POST", body: { phone } });
  assert.equal(o.status, 200);
  const v = await api("/api/auth/otp/verify", { method: "POST", body: { phone, code: o.json.devCode, ...extra } });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return v.json.token as string;
}

before(async () => {
  stopDb = await startTestDb();
  const { seed } = await import("../db/seed.js");
  await seed();
  const { createApp } = await import("../app.js");
  server = (await createApp()).listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  const { closeDb } = await import("../db/connection.js");
  await closeDb();
  await stopDb();
});

test("public search only returns live listings and hides the vault", async () => {
  const list = await api("/api/public/properties?type=plot");
  assert.equal(list.status, 200);
  assert.ok(list.json.total >= 3);
  assert.ok(list.json.items.every((p: any) => p.status === "live"));
  const detail = await api(`/api/public/properties/${list.json.items[0].id}`);
  assert.equal(detail.json.vaultUnlocked, false);
  assert.equal(detail.json.verification.managementApproval, true);
});

test("role protection: buyers cannot open the console, staff need the right role", async () => {
  const buyer = await otpLogin("9845000002");
  assert.equal((await api("/api/console/leads", { token: buyer })).status, 403);
  assert.equal((await api("/api/console/leads")).status, 401);
  const agent = await staffLogin("agent@ocean9.in");
  assert.equal((await api("/api/console/dashboard", { token: agent })).status, 403);
});

test("OTP rejects wrong codes", async () => {
  await api("/api/auth/otp/request", { method: "POST", body: { phone: "9811111111" } });
  const bad = await api("/api/auth/otp/verify", { method: "POST", body: { phone: "9811111111", code: "000000", name: "X Y", consent: true } });
  assert.equal(bad.status, 400);
});

test("OTP signup tracks and saves email address and rejects invalid format", async () => {
  const req = await api("/api/auth/otp/request", { method: "POST", body: { phone: "9811111199" } });
  assert.equal(req.status, 200);

  // Reject malformed email
  const badEmail = await api("/api/auth/otp/verify", {
    method: "POST",
    body: { phone: "9811111199", code: req.json.devCode, name: "Email Tester", email: "invalid-email-format", consent: true, role: "buyer" },
  });
  assert.equal(badEmail.status, 400);

  // Accept valid email
  const verify = await api("/api/auth/otp/verify", {
    method: "POST",
    body: { phone: "9811111199", code: req.json.devCode, name: "Email Tester", email: "tester@ocean9.in", consent: true, role: "buyer" },
  });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.user.email, "tester@ocean9.in");
  assert.equal(verify.json.user.name, "Email Tester");
});

test("full lifecycle: submit -> verify -> approve -> live -> enquire -> token -> unlock", async () => {
  // 1. A new seller signs up and posts a property
  const seller = await otpLogin("9811111112", { name: "New Seller", role: "seller", consent: true });
  const posted = await api("/api/account/properties", { method: "POST", token: seller, body: { propertyType: "plot", purpose: "sale", localityId: 1, areaSqft: 1200, price: 5000000 } });
  assert.equal(posted.status, 201, JSON.stringify(posted.json));
  const pid = posted.json.propertyId as number;

  // not visible publicly yet (PR-5)
  assert.equal((await api(`/api/public/properties/${pid}`)).status, 404);

  const crm = await staffLogin("crm@ocean9.in");
  const agent = await staffLogin("agent@ocean9.in");
  const legal = await staffLogin("legal@ocean9.in");
  const media = await staffLogin("media@ocean9.in");
  const mgr = await staffLogin("manager@ocean9.in");

  // a CRM lead was created automatically
  const leads = await api("/api/console/leads?source=website", { token: crm });
  assert.ok(leads.json.some((l: any) => l.phone === "9811111112"));

  const detail = async () => (await api(`/api/console/properties/${pid}`, { token: mgr })).json;
  const taskOf = async (key: string) => (await detail()).tasks.find((t: any) => t.stepKey === key);

  // 2. Front office completes details -> three parallel tasks open
  let d = await detail();
  assert.equal(d.tasks.find((t: any) => t.stepKey === "front_office").status, "in_progress");
  assert.equal((await taskOf("field_visit")).status, "not_started");
  const fo = await taskOf("front_office");
  assert.equal((await api(`/api/console/tasks/${fo.id}/complete`, { method: "POST", token: crm, body: { findings: "Details and documents collected" } })).status, 200);
  for (const k of ["field_visit", "legal_check", "media_capture"]) assert.equal((await taskOf(k)).status, "in_progress", k);
  assert.equal((await detail()).property.status, "being_verified");

  // 3. Management cannot approve early (PR-5)
  assert.equal((await api(`/api/console/properties/${pid}/approve`, { method: "POST", token: mgr, body: {} })).status, 409);

  // 4. Legal check requires a written opinion first
  const lt = await taskOf("legal_check");
  assert.equal((await api(`/api/console/tasks/${lt.id}/complete`, { method: "POST", token: legal, body: { findings: "ok ok" } })).status, 409);
  assert.equal((await api(`/api/console/properties/${pid}/legal-opinion`, { method: "PUT", token: legal, body: { summary: "Clear and marketable title, 30 year search.", verdict: "clear" } })).status, 200);
  assert.equal((await api(`/api/console/tasks/${lt.id}/complete`, { method: "POST", token: legal, body: { findings: "Opinion written" } })).status, 200);

  // 5. Agent completes the field visit
  const ft = await taskOf("field_visit");
  assert.equal((await api(`/api/console/tasks/${ft.id}/complete`, { method: "POST", token: agent, body: { findings: "Site matches documents" } })).status, 200);

  // 6. Media needs a photo. Upload via multipart.
  const mt = await taskOf("media_capture");
  assert.equal((await api(`/api/console/tasks/${mt.id}/complete`, { method: "POST", token: media, body: { findings: "done done" } })).status, 409);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }), "cover.jpg");
  const up = await fetch(`${base}/api/console/properties/${pid}/media`, { method: "POST", headers: { authorization: `Bearer ${media}` }, body: form });
  assert.equal(up.status, 201);
  assert.equal((await api(`/api/console/tasks/${mt.id}/complete`, { method: "POST", token: media, body: { findings: "Photos uploaded" } })).status, 200);

  // 7. Approval opens, management approves -> live
  assert.equal((await taskOf("management_approval")).status, "in_progress");
  assert.equal((await api(`/api/console/properties/${pid}/approve`, { method: "POST", token: mgr, body: { comment: "Good" } })).status, 200);
  assert.equal((await api(`/api/public/properties/${pid}`)).json.status, "live");

  // 8. Buyer shows interest -> lead + deal created
  const buyer = await otpLogin("9845000002");
  const enq = await api("/api/account/enquiries", { method: "POST", token: buyer, body: { propertyId: pid } });
  assert.equal(enq.status, 201);
  const deals = await api("/api/console/deals", { token: crm });
  const deal = deals.json.find((x: any) => x.propertyId === pid);
  assert.ok(deal);
  assert.equal(deal.stage, "interest");

  // vault is locked; unlock needs a recorded token
  assert.equal((await api(`/api/account/properties/${pid}/vault`, { token: buyer })).status, 403);
  assert.equal((await api(`/api/console/deals/${deal.id}/documents-access`, { method: "POST", token: mgr, body: { unlocked: true } })).status, 409);
  assert.equal((await api(`/api/console/deals/${deal.id}/tokens`, { method: "POST", token: crm, body: { amount: 100000, mode: "bank_transfer", reference: "UTR1" } })).status, 201);

  // 9. Management unlocks; buyer now sees the legal opinion
  assert.equal((await api(`/api/console/deals/${deal.id}/documents-access`, { method: "POST", token: mgr, body: { unlocked: true } })).status, 200);
  const vault = await api(`/api/account/properties/${pid}/vault`, { token: buyer });
  assert.equal(vault.status, 200);
  assert.equal(vault.json.legalOpinion.verdict, "clear");

  // 10. Refund keeps the configured percentage, CRM cannot waive it
  const tokens = (await api(`/api/console/deals/${deal.id}`, { token: crm })).json.tokens;
  const waiveByCrm = await api(`/api/console/deals/${deal.id}/tokens/${tokens[0].id}/refund`, { method: "POST", token: crm, body: { waiveRetention: true } });
  assert.equal(waiveByCrm.status, 403);
  const refund = await api(`/api/console/deals/${deal.id}/tokens/${tokens[0].id}/refund`, { method: "POST", token: crm, body: { waiveRetention: false } });
  assert.equal(refund.json.retained, 5000);
  assert.equal(refund.json.refunded, 95000);

  // 11. Everything was audited and the audit log cannot be edited
  const audit = await api("/api/console/admin/audit", { token: mgr });
  assert.ok(audit.json.some((a: any) => a.action === "property.approve"));
  const { run } = await import("../db/connection.js");
  await assert.rejects(() => run("DELETE FROM audit_log"), /append-only/);
  await assert.rejects(() => run("DELETE FROM properties"), /permanent/);
});

test("duplicate leads are blocked", async () => {
  const crm = await staffLogin("crm@ocean9.in");
  const r = await api("/api/console/leads", { method: "POST", token: crm, body: { name: "Dup Test", phone: "9900000001", type: "buyer" } });
  assert.equal(r.status, 409);
});
