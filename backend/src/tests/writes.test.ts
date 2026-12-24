import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { startTestDb } from "./testDb.js";

/** Write endpoints the lifecycle test does not reach, run against real PostgreSQL. */
process.env.OTP_DEV_MODE = "true";
process.env.NODE_ENV = "test";

let server: Server;
let stopDb: () => Promise<void>;
let base = "";
const tokens: Record<string, string> = {};

async function api(path: string, method: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function staff(email: string) {
  const r = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "Ocean@9demo" }) });
  return ((await r.json()) as any).token as string;
}

before(async () => {
  stopDb = await startTestDb();
  const { seed } = await import("../db/seed.js");
  await seed();
  const { createApp } = await import("../app.js");
  server = (await createApp()).listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  for (const [k, e] of [["admin", "admin@ocean9.in"], ["mgr", "manager@ocean9.in"], ["crm", "crm@ocean9.in"], ["media", "media@ocean9.in"]]) tokens[k] = await staff(e);
  const hdr = { "content-type": "application/json" };
  const o: any = await (await fetch(base + "/api/auth/otp/request", { method: "POST", headers: hdr, body: JSON.stringify({ phone: "9845000002" }) })).json();
  const v: any = await (await fetch(base + "/api/auth/otp/verify", { method: "POST", headers: hdr, body: JSON.stringify({ phone: "9845000002", code: o.devCode }) })).json();
  tokens.buyer = v.token;
});

after(async () => {
  server.close();
  const { closeDb } = await import("../db/connection.js");
  await closeDb();
  await stopDb();
});

test("admin: users, cities, localities, checklists", async () => {
  const { admin } = tokens;
  const u = await api("/api/console/admin/users", "POST", admin, { name: "Test Agent", role: "agent", email: "t.agent@ocean9.in", password: "Password123", cityId: 1 });
  assert.equal(u.status, 201, JSON.stringify(u.json));
  const dup = await api("/api/console/admin/users", "POST", admin, { name: "Test Agent 2", role: "agent", email: "t.agent@ocean9.in", password: "Password123" });
  assert.equal(dup.status, 409);
  assert.equal((await api(`/api/console/admin/users/${u.json.id}`, "PATCH", admin, { tier: "gold", cityId: null, active: true })).status, 200);
  assert.equal((await api(`/api/console/admin/users/${u.json.id}`, "PATCH", admin, { role: "legal" })).status, 200);
  const c = await api("/api/console/admin/cities", "POST", admin, { name: "Hubli", state: "Karnataka" });
  assert.equal(c.status, 201, JSON.stringify(c.json));
  assert.equal((await api("/api/console/admin/localities", "POST", admin, { cityId: c.json.id, name: "Keshwapur" })).status, 201);
  const cl = await api("/api/console/admin/checklists", "POST", admin, { propertyType: "plot", category: "Test certificate", required: false });
  assert.equal(cl.status, 201, JSON.stringify(cl.json));
  assert.equal((await api("/api/console/admin/checklists", "POST", admin, { propertyType: "plot", category: "Test certificate" })).status, 201);
  const masters = (await api("/api/console/admin/masters", "GET", admin)).json;
  const row = masters.checklists.find((x: any) => x.category === "Test certificate");
  assert.equal(await api(`/api/console/admin/checklists/${row.id}`, "DELETE", admin).then((r) => r.status), 200);
});

test("leads: update with explicit nulls and dates, interaction, convert", async () => {
  const { crm } = tokens;
  const created = await api("/api/console/leads", "POST", crm, { name: "Walk In", phone: "9900011122", type: "buyer", budget: 5000000, nextFollowUp: "2030-01-15" });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const id = created.json.id;
  assert.equal((await api(`/api/console/leads/${id}`, "PATCH", crm, { nextFollowUp: "2030-02-01", assignedTo: null, status: "contacted" })).status, 200);
  const det = (await api(`/api/console/leads/${id}`, "GET", crm)).json;
  assert.equal(det.lead.next_follow_up, "2030-02-01");
  assert.equal((await api(`/api/console/leads/${id}`, "PATCH", crm, { nextFollowUp: null })).status, 200);
  assert.equal((await api(`/api/console/leads/${id}/interactions`, "POST", crm, { channel: "call", notes: "Spoke to buyer", followUpDate: "2030-03-01" })).status, 201);
  const conv = await api(`/api/console/leads/${id}/convert`, "POST", crm, {});
  assert.equal(conv.status, 200, JSON.stringify(conv.json));
  const custId = conv.json.customerId;
  assert.equal((await api(`/api/console/customers/${custId}/vetting`, "PATCH", crm, { identity: true, seriousness: true, financial: false, notes: "ok" })).status, 200);
  assert.equal((await api(`/api/console/customers/${custId}/interactions`, "POST", crm, { channel: "note", notes: "Added", followUpDate: "2030-04-01" })).status, 201);
});

test("properties: comment, reject, flag, status, media delete, edit", async () => {
  const { mgr, media, crm, admin } = tokens;
  const list = (await api("/api/console/properties?status=being_verified", "GET", mgr)).json;
  const pending = list[0];
  assert.ok(pending, "a property under verification exists");
  const id = pending.id;
  assert.equal((await api(`/api/console/properties/${id}/comment`, "POST", crm, { comment: "Please check the khata" })).status, 201);
  assert.equal((await api(`/api/console/properties/${id}`, "PATCH", crm, { title: "Edited title", price: 9000000 })).status, 200);
  assert.equal((await api(`/api/console/properties/${id}/flag-investment`, "POST", mgr, { flag: true })).status, 200);
  assert.equal((await api(`/api/console/properties/${id}/reject`, "POST", mgr, { comment: "Documents are incomplete" })).status, 200);
  const live = (await api("/api/console/properties?status=live", "GET", mgr)).json;
  const liveId = live[0].id;
  assert.equal((await api(`/api/console/properties/${liveId}/status`, "POST", mgr, { status: "withdrawn" })).status, 200);
  assert.equal((await api(`/api/console/properties/${liveId}/status`, "POST", mgr, { status: "live" })).status, 200);
  const detail = (await api(`/api/console/properties/${liveId}`, "GET", mgr)).json;
  const mid = detail.media?.[0]?.id;
  assert.ok(mid);
  assert.equal((await api(`/api/console/properties/${liveId}/media/${mid}`, "DELETE", media)).status, 200);
  void admin;
});

test("tasks and deals: skip, reassign, waive token, edit with dates", async () => {
  const { mgr, crm, admin } = tokens;
  const tasks = (await api("/api/console/tasks?all=1", "GET", admin)).json;
  const open = tasks[0];
  assert.ok(open);
  const users = (await api("/api/console/leads/meta/assignees", "GET", crm)).json;
  assert.equal((await api(`/api/console/tasks/${open.id}/reassign`, "POST", mgr, { assigneeId: users[0].id, deadline: "2030-05-01" })).status, 200);
  const deals = (await api("/api/console/deals", "GET", crm)).json;
  const d = deals[0];
  assert.ok(d);
  assert.equal((await api(`/api/console/deals/${d.id}/waive-token`, "POST", mgr, {})).status, 200);
  const patch = await api(`/api/console/deals/${d.id}`, "PATCH", crm, { stage: "registration", agreedPrice: 8000000, registrationDate: "2030-06-01" });
  assert.equal(patch.status, 200, JSON.stringify(patch.json));
  const detail = (await api(`/api/console/deals/${d.id}`, "GET", crm)).json;
  const due = detail.deal.title_transfer_due;
  assert.equal(due, "2030-07-31");
});

test("shortlist add and remove", async () => {
  const { buyer } = tokens;
  assert.equal((await api("/api/account/shortlist/1", "PUT", buyer)).status, 200);
  assert.equal((await api("/api/account/shortlist/1", "PUT", buyer)).status, 200);
  assert.equal((await api("/api/account/shortlist/1", "DELETE", buyer)).status, 200);
});


test("requirements: buyer posts, sees own, CRM sees it on the lead, others blocked", async () => {
  const { buyer, crm, mgr } = tokens;
  const payload = { propertyType: "plot", purpose: "sale", locality: "Vijayanagar", budgetMin: 4000000, budgetMax: 6000000, areaMin: 1200, notes: "East facing, A khata" };
  const post = await api("/api/account/requirements", "POST", buyer, payload);
  assert.equal(post.status, 201, JSON.stringify(post.json));

  // The buyer sees their own requirement
  const mine = await api("/api/account/requirements", "GET", buyer);
  assert.equal(mine.status, 200);
  assert.equal(mine.json[0].id, post.json.requirementId);
  assert.equal(mine.json[0].budgetMax, 6000000);
  assert.equal(mine.json[0].areaMin, 1200);

  // Bad input is rejected
  assert.equal((await api("/api/account/requirements", "POST", buyer, { propertyType: "castle" })).status, 400);
  assert.equal((await fetch(base + "/api/account/requirements", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 401);

  // CRM and management see it on the lead, with the full detail
  const leads = await api("/api/console/leads", "GET", crm);
  const lead = leads.json.find((l: any) => l.phone === "9845000002" && l.source === "website");
  assert.ok(lead, "a website lead was created");
  const detail = await api(`/api/console/leads/${lead.id}`, "GET", crm);
  assert.equal(detail.status, 200);
  assert.ok(detail.json.requirements.some((r: any) => r.id === post.json.requirementId && r.areaMin === 1200 && r.budgetMin === 4000000));
  assert.match(detail.json.lead.notes, /min size 1200/);
  assert.equal((await api(`/api/console/leads/${lead.id}`, "GET", mgr)).status, 200);

  // The buyer, and staff outside CRM, cannot open the lead
  assert.equal((await api(`/api/console/leads/${lead.id}`, "GET", buyer)).status, 403);
  const agent = await staff("agent@ocean9.in");
  assert.equal((await api(`/api/console/leads/${lead.id}`, "GET", agent)).status, 403);
});


test("plot width and length: saved on post, returned by the public API, editable by CRM", async () => {
  const { buyer, crm } = tokens;
  const post = await api("/api/account/properties", "POST", buyer, { propertyType: "plot", purpose: "sale", localityId: 1, areaSqft: 1200, widthFt: 30, lengthFt: 40, price: 4500000 });
  assert.equal(post.status, 201, JSON.stringify(post.json));
  // Not live yet, so staff read it through the console
  const before = (await api(`/api/public/properties/${post.json.propertyId}`, "GET", crm)).json;
  assert.equal(before.widthFt, 30);
  assert.equal(before.lengthFt, 40);
  // Zero and negative sizes are rejected
  assert.equal((await api("/api/account/properties", "POST", buyer, { propertyType: "plot", localityId: 1, areaSqft: 1200, widthFt: 0, lengthFt: 40 })).status, 400);
  // CRM can correct it
  assert.equal((await api(`/api/console/properties/${post.json.propertyId}`, "PATCH", crm, { widthFt: 40, lengthFt: 60, areaSqft: 2400 })).status, 200);
  const after = (await api(`/api/public/properties/${post.json.propertyId}`, "GET", crm)).json;
  assert.equal(after.widthFt, 40);
  assert.equal(after.area, 2400);
  // Live seed listings carry their size too (used to draw the plot on the map)
  const live = (await api("/api/public/properties?type=plot", "GET", "")).json.items;
  assert.ok(live.some((p: any) => p.widthFt === 30 && p.lengthFt === 40));
});

async function importCsv(token: string, csv: string, dryRun: boolean) {
  const res = await fetch(`${base}/api/console/admin/import/properties?dryRun=${dryRun ? 1 : 0}`, {
    method: "POST",
    headers: { "content-type": "text/csv", authorization: `Bearer ${token}` },
    body: csv,
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

test("CSV import: preview saves nothing, import creates, re-run skips, one bad row rejects the file, admin only", async () => {
  const { admin, crm, buyer } = tokens;
  const head = "external_ref,title,property_type,purpose,city,locality,area_sqft,width_ft,length_ft,price,owner_name,owner_phone,lat,lng\r\n";
  const good =
    head +
    'T-1,"Plot, corner",plot,sale,Mysore,Vijayanagar,,30,40,"54,00,000",Ramesh Kumar,+91 98450 11111,12.33,76.6\r\n' +
    "T-2,,flat,rent,,Hebbal,1100,,,18000,,,,\r\n";

  // Template is admin only and has the header row
  const tpl = await fetch(`${base}/api/console/admin/import/properties/template`, { headers: { authorization: `Bearer ${admin}` } });
  assert.equal(tpl.status, 200);
  assert.ok((await tpl.text()).startsWith("external_ref,title,property_type"));
  assert.equal((await fetch(`${base}/api/console/admin/import/properties/template`, { headers: { authorization: `Bearer ${crm}` } })).status, 403);

  // CRM and buyer cannot import
  assert.equal((await importCsv(crm, good, false)).status, 403);
  assert.equal((await importCsv(buyer, good, false)).status, 403);

  // Preview creates nothing
  const prev = await importCsv(admin, good, true);
  assert.equal(prev.status, 200, JSON.stringify(prev.json));
  assert.equal(prev.json.created, 2);
  assert.equal(prev.json.errorCount, 0);
  assert.equal(prev.json.committed, false);
  const { get } = await import("../db/connection.js");
  assert.equal((await get<{ n: number }>("SELECT COUNT(*) AS n FROM properties WHERE external_ref LIKE 'T-%'"))!.n, 0);

  // Real import: width x length fills the area, status is submitted, owner and tasks exist
  const real = await importCsv(admin, good, false);
  assert.equal(real.json.committed, true);
  assert.equal(real.json.created, 2);
  const p1 = (await get<any>("SELECT * FROM properties WHERE external_ref = 'T-1'"))!;
  assert.equal(p1.status, "submitted");
  assert.equal(p1.title, "Plot, corner");
  assert.equal(p1.price, 5400000);
  assert.equal(p1.area_sqft, 1200);
  assert.equal(p1.width_ft, 30);
  const p2 = (await get<any>("SELECT * FROM properties WHERE external_ref = 'T-2'"))!;
  assert.equal(p2.purpose, "rent");
  assert.equal(p2.title, "Flat in Hebbal");
  assert.equal((await get<{ n: number }>("SELECT COUNT(*) AS n FROM ownership_records WHERE property_id = ?", p1.id))!.n, 1);
  assert.equal((await get<{ phone: string }>("SELECT c.phone FROM ownership_records o JOIN customers c ON c.id = o.customer_id WHERE o.property_id = ?", p1.id))!.phone, "9845011111");
  assert.ok((await get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks WHERE property_id = ?", p1.id))!.n > 0);

  // Same file again: everything is skipped, no duplicates
  const again = await importCsv(admin, good, false);
  assert.equal(again.json.created, 0);
  assert.equal(again.json.skipped, 2);

  // One bad row rejects the whole file, with a clear message
  const bad = await importCsv(admin, head + "T-3,,plot,sale,Mysore,Vijayanagar,1000,,,500000,,,,\r\n" + "T-4,,plot,sale,Mysore,Nowhereville,1000,,,500000,,,,\r\n", false);
  assert.equal(bad.status, 200);
  assert.equal(bad.json.committed, false);
  assert.equal(bad.json.errorCount, 1);
  assert.match(bad.json.rows[1].messages[0], /Nowhereville/);
  assert.equal((await get<{ n: number }>("SELECT COUNT(*) AS n FROM properties WHERE external_ref IN ('T-3','T-4')"))!.n, 0);

  // Missing required column, duplicate ref inside the file, bad numbers
  assert.equal((await importCsv(admin, "title,price\r\nx,1\r\n", true)).status, 400);
  const dup = await importCsv(admin, head + "T-5,,plot,sale,,,1000,,,1,,,,\r\nT-5,,plot,sale,,,1000,,,1,,,,\r\n", true);
  assert.match(dup.json.rows[1].messages[0], /more than once/);
  const nums = await importCsv(admin, head + "T-6,,plot,sale,,,abc,,,0,,,,\r\n", true);
  assert.equal(nums.json.errorCount, 1);
});
