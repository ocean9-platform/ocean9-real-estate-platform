import { Router } from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { insert, all, get, run } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { env } from "../../config/env.js";
import { audit } from "../../services/audit.js";
import { completeTask, readyForApproval } from "../../services/workflow.js";
import { VAULT_ROLES } from "../../config/constants.js";

export const propertiesRouter = Router();
const internal = requireRole("crm", "agent", "legal", "media", "admin", "management");

const privateDir = path.join(env.uploadDir, "private");
const publicDir = path.join(env.uploadDir, "public");
fs.mkdirSync(privateDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const ALLOWED_DOCS = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const ALLOWED_MEDIA = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"];

const storage = (dir: string) =>
  multer.diskStorage({
    destination: dir,
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
  });
const docUpload = multer({
  storage: storage(privateDir),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => (ALLOWED_DOCS.includes(f.mimetype) ? cb(null, true) : cb(new HttpError(400, "Only PDF or image files are allowed"))),
});
const mediaUpload = multer({
  storage: storage(publicDir),
  limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => (ALLOWED_MEDIA.includes(f.mimetype) ? cb(null, true) : cb(new HttpError(400, "Only photos (JPG/PNG/WebP) or MP4 video are allowed"))),
});

propertiesRouter.get("/", internal, async (req, res) => {
  const sc = cityScope(req, "p.city_id");
  const where = [sc.sql];
  const params: unknown[] = [...sc.params];
  if (typeof req.query.status === "string" && req.query.status) {
    where.push("p.status = ?");
    params.push(req.query.status);
  }
  if (typeof req.query.q === "string" && req.query.q) {
    where.push("(p.title ILIKE ? OR l.name ILIKE ?)");
    params.push(`%${req.query.q}%`, `%${req.query.q}%`);
  }
  res.json(
    await all(
      `SELECT p.id, p.title, p.property_type AS type, p.purpose, p.price, p.area_sqft AS area, p.status, c.name AS city, l.name AS locality,
              p.company_investment AS companyInvestment, p.created_at AS createdAt,
              (SELECT COUNT(*) FROM tasks t WHERE t.property_id = p.id AND t.status = 'done') AS tasksDone,
              (SELECT COUNT(*) FROM tasks t WHERE t.property_id = p.id) AS tasksTotal,
              (SELECT COUNT(*) FROM tasks t WHERE t.property_id = p.id AND t.escalated = 1) AS escalations
         FROM properties p JOIN cities c ON c.id = p.city_id LEFT JOIN localities l ON l.id = p.locality_id
        WHERE ${where.join(" AND ")} ORDER BY p.id DESC LIMIT 300`,
      ...params,
    ),
  );
});

/** Property detail with verification tab: tasks, digilocker, legal opinion, activity (screen design). */
propertiesRouter.get("/:id", internal, async (req, res) => {
  const id = Number(req.params.id);
  const p = await get<any>(
    `SELECT p.*, c.name AS city, l.name AS locality FROM properties p JOIN cities c ON c.id = p.city_id LEFT JOIN localities l ON l.id = p.locality_id WHERE p.id = ?`,
    id,
  );
  if (!p) throw new HttpError(404, "Property not found");
  const tasks = await all(
    `SELECT t.id, t.step_key AS stepKey, t.title, t.position, t.parallel_group AS parallelGroup, t.assignee_role AS assigneeRole, t.assignee_id AS assigneeId,
            u.name AS assigneeName, t.deadline, t.status, t.findings, t.escalated, t.optional, t.completed_at AS completedAt
       FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.property_id = ? ORDER BY t.position, t.id`,
    id,
  );
  const checklist = await all(
    `SELECT dc.category, dc.required,
            (SELECT COUNT(*) FROM documents d WHERE d.property_id = ? AND d.category = dc.category) AS received
       FROM document_checklists dc WHERE dc.property_type = ? ORDER BY dc.id`,
    id, p.property_type,
  );
  const documents = await all(
    `SELECT d.id, d.category, d.original_name AS name, d.size_bytes AS size, d.version, d.created_at AS createdAt, u.name AS uploadedBy
       FROM documents d LEFT JOIN users u ON u.id = d.uploaded_by WHERE d.property_id = ? ORDER BY d.id DESC`,
    id,
  );
  const legalOpinion = await get(
    `SELECT lo.verdict, lo.summary, lo.updated_at AS updatedAt, u.name AS author FROM legal_opinions lo LEFT JOIN users u ON u.id = lo.author_id WHERE lo.property_id = ?`,
    id,
  );
  const media = await all("SELECT id, media_type AS type, url, is_cover AS isCover FROM media WHERE property_id = ? ORDER BY is_cover DESC, id", id);
  const owners = await all(
    `SELECT o.id, o.relationship, o.from_date AS fromDate, o.to_date AS toDate, c.id AS customerId, c.name, c.phone
       FROM ownership_records o JOIN customers c ON c.id = o.customer_id WHERE o.property_id = ? ORDER BY o.id`,
    id,
  );
  const activity = await all(
    `SELECT a.id, a.action, a.created_at AS createdAt, a.user_role AS role, u.name AS user, a.after_json AS after
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.entity = 'property' AND a.entity_id = ? ORDER BY a.id DESC LIMIT 50`,
    id,
  );
  res.json({ property: p, tasks, checklist, documents, legalOpinion: legalOpinion ?? null, media, owners, activity, readyForApproval: await readyForApproval(id) });
});

const editSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  price: z.number().int().positive().optional(),
  areaSqft: z.number().positive().optional(),
  widthFt: z.number().positive().max(10000).optional(),
  lengthFt: z.number().positive().max(10000).optional(),
  address: z.string().max(250).optional(),
  facing: z.string().max(20).optional(),
  khata: z.string().max(40).optional(),
  approval: z.string().max(60).optional(),
  description: z.string().max(1500).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  localityId: z.number().int().optional(),
});
propertiesRouter.patch(
  "/:id",
  requireRole("crm", "admin", "management"),
  validate(editSchema),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const b = req.body as z.infer<typeof editSchema>;
    await run(
      `UPDATE properties SET title=COALESCE(?,title), price=COALESCE(?,price), area_sqft=COALESCE(?,area_sqft), address=COALESCE(?,address), facing=COALESCE(?,facing),
         khata=COALESCE(?,khata), approval=COALESCE(?,approval), description=COALESCE(?,description), lat=COALESCE(?,lat), lng=COALESCE(?,lng),
         locality_id=COALESCE(?,locality_id), width_ft=COALESCE(?,width_ft), length_ft=COALESCE(?,length_ft), updated_at=now() WHERE id=?`,
      b.title ?? null, b.price ?? null, b.areaSqft ?? null, b.address ?? null, b.facing ?? null, b.khata ?? null, b.approval ?? null, b.description ?? null,
      b.lat ?? null, b.lng ?? null, b.localityId ?? null, b.widthFt ?? null, b.lengthFt ?? null, id,
    );
    await audit({ req, action: "property.edit", entity: "property", entityId: id, after: b });
    res.json({ ok: true });
  }),
);

// ---------- Management: approve / reject / comment / flag (MG-2, MG-5) ----------
propertiesRouter.post(
  "/:id/approve",
  requireRole("management", "admin"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const p = await get<any>("SELECT status FROM properties WHERE id = ?", id);
    if (!p) throw new HttpError(404, "Property not found");
    if (!await readyForApproval(id)) throw new HttpError(409, "Field visit, legal check and media capture must all be finished first (PR-5)");
    if (!await get("SELECT 1 FROM legal_opinions WHERE property_id = ?", id)) throw new HttpError(409, "A legal opinion must be written before approval");
    if (!await get("SELECT 1 FROM media WHERE property_id = ?", id)) throw new HttpError(409, "At least one photo is required before going live");
    const task = await get<{ id: number }>("SELECT id FROM tasks WHERE property_id = ? AND step_key = 'management_approval'", id);
    if (task) await completeTask(task.id, req.body?.comment ?? "Approved");
    await run("UPDATE properties SET status='live', live_at=now(), updated_at=now() WHERE id=?", id);
    await audit({ req, action: "property.approve", entity: "property", entityId: id, before: { status: p.status }, after: { status: "live", comment: req.body?.comment } });
    res.json({ ok: true, status: "live" });
  }),
);

propertiesRouter.post(
  "/:id/reject",
  requireRole("management", "admin"),
  validate(z.object({ comment: z.string().trim().min(3).max(500) })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    // Sent back: re-open the front-office task so the team can fix and resubmit
    await run("UPDATE properties SET status='submitted', updated_at=now() WHERE id=?", id);
    await run("UPDATE tasks SET status='in_progress', completed_at=NULL, findings = COALESCE(findings,'') || chr(10) || ? WHERE property_id=? AND step_key='front_office'", `Sent back: ${req.body.comment}`, id);
    await run("UPDATE tasks SET status='not_started' WHERE property_id=? AND step_key='management_approval'", id);
    await audit({ req, action: "property.reject", entity: "property", entityId: id, after: { comment: req.body.comment } });
    res.json({ ok: true });
  }),
);

propertiesRouter.post(
  "/:id/comment",
  internal,
  validate(z.object({ comment: z.string().trim().min(1).max(500) })),
  wrap(async (req, res) => {
    await audit({ req, action: "property.comment", entity: "property", entityId: Number(req.params.id), after: { comment: req.body.comment } });
    res.status(201).json({ ok: true });
  }),
);

propertiesRouter.post(
  "/:id/flag-investment",
  requireRole("management", "admin"),
  validate(z.object({ flag: z.boolean() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    await run("UPDATE properties SET company_investment = ? WHERE id = ?", Number(req.body.flag), id);
    await audit({ req, action: "property.flag_investment", entity: "property", entityId: id, after: req.body });
    res.json({ ok: true });
  }),
);

propertiesRouter.post(
  "/:id/status",
  requireRole("management", "admin"),
  validate(z.object({ status: z.enum(["sold", "rented", "withdrawn", "live"]) })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    await run("UPDATE properties SET status=?, updated_at=now() WHERE id=?", req.body.status, id);
    await audit({ req, action: "property.status", entity: "property", entityId: id, after: req.body });
    res.json({ ok: true });
  }),
);

// ---------- Digilocker (DL-1..DL-5) ----------
propertiesRouter.post(
  "/:id/documents",
  requireRole("crm", "agent", "legal", "admin", "management"),
  docUpload.single("file"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const p = await get<any>("SELECT city_id FROM properties WHERE id = ?", id);
    if (!p) throw new HttpError(404, "Property not found");
    if (!req.file) throw new HttpError(400, "Choose a file to upload");
    const category = String(req.body.category || "Other");
    const version = ((await get<{ v: number }>("SELECT COALESCE(MAX(version),0)+1 AS v FROM documents WHERE property_id = ? AND category = ?", id, category))!).v;
    const docId = Number(
      await insert(
        `INSERT INTO documents (property_id, city_id, category, original_name, stored_name, mime_type, size_bytes, version, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?)`,
        id, p.city_id, category, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, version, req.user!.id,
      ),
    );
    await audit({ req, action: "document.upload", entity: "property", entityId: id, after: { documentId: docId, category } });
    res.status(201).json({ id: docId });
  }),
);

propertiesRouter.get("/:id/access-log", requireRole("admin", "management", "legal"), async (req, res) => {
  res.json(
    await all(
      `SELECT l.id, l.action, l.created_at AS createdAt, u.name AS user, u.role, d.category, d.original_name AS document
         FROM document_access_log l JOIN documents d ON d.id = l.document_id JOIN users u ON u.id = l.user_id
        WHERE d.property_id = ? ORDER BY l.id DESC LIMIT 100`,
      Number(req.params.id),
    ),
  );
});

/** Staff download of a vault document. Every open is logged (DL-5). */
propertiesRouter.get("/documents/:docId/download", requireRole(...(VAULT_ROLES as any)), async (req, res) => {
  const doc = await get<any>("SELECT * FROM documents WHERE id = ?", Number(req.params.docId));
  if (!doc) throw new HttpError(404, "Document not found");
  await run("INSERT INTO document_access_log (document_id, user_id, action, ip) VALUES (?,?, 'download', ?)", doc.id, req.user!.id, req.ip);
  const file = path.join(privateDir, doc.stored_name);
  if (!fs.existsSync(file)) throw new HttpError(404, "Demo record: no file was uploaded for this document");
  res.download(file, doc.original_name);
});

// ---------- Legal opinion (DL-3): one current opinion per property ----------
propertiesRouter.put(
  "/:id/legal-opinion",
  requireRole("legal", "admin"),
  validate(z.object({ summary: z.string().trim().min(10).max(4000), verdict: z.enum(["clear", "clear_with_conditions", "not_clear"]) })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    await run(
      `INSERT INTO legal_opinions (property_id, author_id, summary, verdict) VALUES (?,?,?,?)
       ON CONFLICT(property_id) DO UPDATE SET author_id=excluded.author_id, summary=excluded.summary, verdict=excluded.verdict, updated_at=now()`,
      id, req.user!.id, req.body.summary, req.body.verdict,
    );
    await audit({ req, action: "legal.opinion", entity: "property", entityId: id, after: { verdict: req.body.verdict } });
    res.json({ ok: true });
  }),
);

// ---------- Media (MD-1) ----------
propertiesRouter.post(
  "/:id/media",
  requireRole("media", "agent", "admin", "management"),
  mediaUpload.single("file"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (!req.file) throw new HttpError(400, "Choose a photo or video");
    const type = req.file.mimetype.startsWith("video") ? "video" : "photo";
    const hasCover = await get("SELECT 1 FROM media WHERE property_id = ? AND is_cover = 1", id);
    await run(
      "INSERT INTO media (property_id, media_type, stored_name, url, is_cover, uploaded_by) VALUES (?,?,?,?,?,?)",
      id, type, req.file.filename, `/uploads/${req.file.filename}`, hasCover || type === "video" ? 0 : 1, req.user!.id,
    );
    await audit({ req, action: "media.upload", entity: "property", entityId: id, after: { type } });
    res.status(201).json({ ok: true });
  }),
);

propertiesRouter.delete("/:id/media/:mediaId", requireRole("media", "admin", "management"), async (req, res) => {
  await run("DELETE FROM media WHERE id = ? AND property_id = ?", Number(req.params.mediaId), Number(req.params.id));
  res.json({ ok: true });
});
