import express, { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { insert, all, get, run } from "../../db/connection.js";
import { requireRole } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { ROLES } from "../../config/constants.js";
import { audit } from "../../services/audit.js";
import { importProperties, templateCsv } from "../../services/importProperties.js";

export const adminRouter = Router();
const admin = requireRole("admin");

// ---------- Users and roles (AD-1) ----------
adminRouter.get("/users", requireRole("admin", "management"), async (_req, res) => {
  res.json(
    await all(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.tier, u.team, u.active, c.name AS city, u.created_at AS createdAt
         FROM users u LEFT JOIN cities c ON c.id = u.city_id ORDER BY u.role, u.name LIMIT 500`,
    ),
  );
});

adminRouter.post(
  "/users",
  admin,
  validate(
    z.object({
      name: z.string().trim().min(2).max(80),
      role: z.enum(ROLES),
      email: z.string().email().optional(),
      phone: z.string().regex(/^[6-9]\d{9}$/).optional(),
      password: z.string().min(8).max(100).optional(),
      cityId: z.number().int().optional(),
      team: z.string().max(40).optional(),
    }),
  ),
  wrap(async (req, res) => {
    const b = req.body;
    const internal = ["crm", "agent", "legal", "media", "admin", "management"].includes(b.role);
    if (internal && (!b.email || !b.password)) throw new HttpError(400, "Staff accounts need an email and a password of at least 8 characters");
    if (!internal && !b.phone) throw new HttpError(400, "Customer accounts need a mobile number");
    const id = Number(
      await insert(
        "INSERT INTO users (name, role, email, phone, password_hash, city_id, team, consent_at) VALUES (?,?,?,?,?,?,?,now())",
        b.name, b.role, b.email?.toLowerCase() ?? null, b.phone ?? null, b.password ? bcrypt.hashSync(b.password, 10) : null, b.cityId ?? null, b.team ?? null,
      ),
    );
    await audit({ req, action: "user.create", entity: "user", entityId: id, after: { role: b.role } });
    res.status(201).json({ id });
  }),
);

adminRouter.patch(
  "/users/:id",
  admin,
  validate(z.object({ role: z.enum(ROLES).optional(), active: z.boolean().optional(), tier: z.enum(["platinum", "gold", "silver", "regular"]).optional(), cityId: z.number().int().nullable().optional(), password: z.string().min(8).optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const b = req.body;
    if (id === req.user!.id && (b.active === false || (b.role && b.role !== "admin"))) throw new HttpError(409, "You cannot remove your own admin access");
    await run(
      `UPDATE users SET role=COALESCE(?,role), active=COALESCE(?,active), tier=COALESCE(?,tier),
         city_id = CASE WHEN ?::int = 1 THEN ?::int ELSE city_id END, password_hash = COALESCE(?, password_hash) WHERE id=?`,
      b.role ?? null, b.active === undefined ? null : Number(b.active), b.tier ?? null,
      "cityId" in b ? 1 : 0, b.cityId ?? null, b.password ? bcrypt.hashSync(b.password, 10) : null, id,
    );
    await audit({ req, action: "user.update", entity: "user", entityId: id, after: { ...b, password: b.password ? "***" : undefined } });
    res.json({ ok: true });
  }),
);

// ---------- Masters (AD-2): cities, localities, checklists ----------
adminRouter.get("/masters", requireRole("admin", "management", "crm"), async (_req, res) => {
  res.json({
    cities: await all("SELECT id, name, state, active FROM cities ORDER BY name"),
    localities: await all("SELECT l.id, l.name, l.city_id AS cityId, c.name AS city FROM localities l JOIN cities c ON c.id = l.city_id ORDER BY c.name, l.name"),
    checklists: await all("SELECT id, property_type AS propertyType, category, required FROM document_checklists ORDER BY property_type, id"),
    workflow: await all("SELECT property_type AS propertyType, step_key AS stepKey, title, position, assignee_role AS assigneeRole, optional, deadline_days AS deadlineDays FROM workflow_steps WHERE property_type = 'plot' ORDER BY position, id"),
  });
});

adminRouter.post(
  "/cities",
  admin,
  validate(z.object({ name: z.string().trim().min(2).max(60), state: z.string().max(60).optional(), lat: z.number().optional(), lng: z.number().optional() })),
  wrap(async (req, res) => {
    const id = Number(await insert("INSERT INTO cities (name, state, lat, lng) VALUES (?,?,?,?)", req.body.name, req.body.state ?? null, req.body.lat ?? null, req.body.lng ?? null));
    await audit({ req, action: "master.city", entity: "city", entityId: id });
    res.status(201).json({ id });
  }),
);

adminRouter.post(
  "/localities",
  admin,
  validate(z.object({ cityId: z.number().int(), name: z.string().trim().min(2).max(60), lat: z.number().optional(), lng: z.number().optional() })),
  wrap(async (req, res) => {
    const id = Number(await insert("INSERT INTO localities (city_id, name, lat, lng) VALUES (?,?,?,?)", req.body.cityId, req.body.name, req.body.lat ?? null, req.body.lng ?? null));
    await audit({ req, action: "master.locality", entity: "locality", entityId: id });
    res.status(201).json({ id });
  }),
);

adminRouter.post(
  "/checklists",
  admin,
  validate(z.object({ propertyType: z.string(), category: z.string().trim().min(2).max(80), required: z.boolean().default(true) })),
  wrap(async (req, res) => {
    await run("INSERT INTO document_checklists (property_type, category, required) VALUES (?,?,?) ON CONFLICT DO NOTHING", req.body.propertyType, req.body.category, Number(req.body.required));
    res.status(201).json({ ok: true });
  }),
);

adminRouter.delete("/checklists/:id", admin, async (req, res) => {
  await run("DELETE FROM document_checklists WHERE id = ?", Number(req.params.id));
  res.json({ ok: true });
});

// ---------- Audit log viewer (WF-8) ----------
adminRouter.get("/audit", requireRole("admin", "management"), async (req, res) => {
  const entity = typeof req.query.entity === "string" ? req.query.entity : null;
  res.json(
    await all(
      `SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.created_at AS createdAt, a.user_role AS role, u.name AS user, a.after_json AS after
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE (?::text IS NULL OR a.entity = ?) ORDER BY a.id DESC LIMIT 200`,
      entity, entity,
    ),
  );
});

// ---------- CSV import of properties ----------
// The file is sent as plain text (Content-Type: text/csv). The global JSON parser ignores it, so a text parser is added here.
adminRouter.get("/import/properties/template", admin, (_req, res) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ocean9-property-import-template.csv"');
  res.send(templateCsv());
});

adminRouter.post(
  "/import/properties",
  admin,
  express.text({ type: ["text/csv", "text/plain"], limit: "2mb" }),
  wrap(async (req, res) => {
    if (typeof req.body !== "string" || !req.body.trim()) throw new HttpError(400, "Send the CSV file as the request body (Content-Type: text/csv)");
    const dryRun = req.query.dryRun === "1" || req.query.dryRun === "true";
    res.json(await importProperties(req.body, { dryRun, userId: req.user!.id, req }));
  }),
);

void get;
