import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { startTestDb } from "./testDb.js";

/**
 * Read-only smoke test: every GET endpoint, with and without filters, must return 200 on PostgreSQL.
 * Catches SQL dialect mistakes in queries the lifecycle test does not reach (search filters, dashboards, lists).
 */
process.env.OTP_DEV_MODE = "true";
process.env.NODE_ENV = "test";

let server: Server;
let stopDb: () => Promise<void>;
let base = "";
let admin = "";
let buyer = "";

async function api(path: string, token?: string) {
  const res = await fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

before(async () => {
  stopDb = await startTestDb();
  const { seed } = await import("../db/seed.js");
  await seed();
  const { createApp } = await import("../app.js");
  server = (await createApp()).listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "admin@ocean9.in", password: "Ocean@9demo" }),
  });
  admin = ((await login.json()) as any).token;
  const o: any = await (await fetch(base + "/api/auth/otp/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: "9845000002" }) })).json();
  const v: any = await (await fetch(base + "/api/auth/otp/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: "9845000002", code: o.devCode }) })).json();
  buyer = v.token;
});

after(async () => {
  server.close();
  const { closeDb } = await import("../db/connection.js");
  await closeDb();
  await stopDb();
});

const publicPaths = [
  "/api/public/meta",
  "/api/public/stats",
  "/api/public/properties",
  "/api/public/properties?purpose=sale",
  "/api/public/properties?type=plot&q=hebbal",
  "/api/public/properties?q=layout&sort=price_asc",
  "/api/public/properties?minPrice=1000000&maxPrice=90000000&sort=newest",
  "/api/public/properties/1",
];
const adminPaths = [
  "/api/auth/me",
  "/api/console/dashboard",
  "/api/console/leads",
  "/api/console/leads?status=new",
  "/api/console/leads/1",
  "/api/console/leads/meta/assignees",
  "/api/console/customers",
  "/api/console/customers?q=priya",
  "/api/console/customers/1",
  "/api/console/properties",
  "/api/console/properties?q=plot",
  "/api/console/properties/1",
  "/api/console/properties/1/access-log",
  "/api/console/tasks",
  "/api/console/tasks?status=in_progress",
  "/api/console/deals",
  "/api/console/deals/1",
  "/api/console/admin/users",
  "/api/console/admin/masters",
  "/api/console/admin/audit",
  "/api/console/admin/audit?entity=property",
];
const buyerPaths = ["/api/account/shortlist", "/api/account/enquiries", "/api/account/my-properties"];

test("public GET endpoints return 200", async () => {
  for (const p of publicPaths) assert.equal((await api(p)).status, 200, p);
});
test("staff GET endpoints return 200", async () => {
  for (const p of adminPaths) assert.equal((await api(p, admin)).status, 200, p);
});
test("buyer GET endpoints return 200", async () => {
  for (const p of buyerPaths) assert.equal((await api(p, buyer)).status, 200, p);
});
test("dashboard numbers are numbers, dates are plain strings", async () => {
  const d = (await api("/api/console/dashboard", admin)).json;
  assert.equal(typeof d.totals.liveListings, "number");
  const leads = (await api("/api/console/leads", admin)).json;
  const withDate = leads.find((l: any) => l.nextFollowUp);
  assert.match(withDate.nextFollowUp, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(leads[0].createdAt, /^\d{4}-\d{2}-\d{2}T/);
});
