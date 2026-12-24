import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import { z } from "zod";
import { insert, all, get, run, tx } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { HttpError, wrap } from "../middleware/errorHandler.js";
import { PROPERTY_TYPES, PURPOSES, VAULT_ROLES } from "../config/constants.js";
import { customerIdForUser } from "./auth.js";
import { createWorkflowForProperty } from "../services/workflow.js";
import { audit } from "../services/audit.js";
import { env } from "../config/env.js";

/** Endpoints for signed-in buyers, sellers, brokers and developers. */
export const accountRouter = Router();
accountRouter.use(requireAuth);

const cityOf = async (userId: number) =>
  (await get<{ city_id: number }>("SELECT city_id FROM users WHERE id = ?", userId))?.city_id ??
  (await get<{ id: number }>("SELECT id FROM cities WHERE name = ?", env.defaultCity))!.id;

/** Round-robin the CRM person with the fewest open leads in the city. */
async function pickCrm(cityId: number): Promise<number | null> {
  return (
    (await get<{ id: number }>(
      `SELECT u.id FROM users u WHERE u.role='crm' AND u.active=1 AND (u.city_id=? OR u.city_id IS NULL)
        ORDER BY (SELECT COUNT(*) FROM leads l WHERE l.assigned_to=u.id AND l.status IN ('new','contacted','qualified')) ASC, u.id LIMIT 1`,
      cityId,
    ))?.id ?? null
  );
}

/** Creates a CRM lead for a customer, or returns the existing open one (LD-2 duplicate block). */
async function leadFor(opts: { cityId: number; name: string; phone: string | null; type: "buyer" | "seller"; source: string; notes: string; budget?: number | null; propertyType?: string | null; location?: string | null }): Promise<number> {
  const dup = opts.phone ? await get<{ id: number }>("SELECT id FROM leads WHERE phone = ? AND status NOT IN ('converted','dropped')", opts.phone) : undefined;
  if (dup) {
    await run("UPDATE leads SET notes = COALESCE(notes,'') || chr(10) || ?, updated_at = now() WHERE id = ?", opts.notes, dup.id);
    return dup.id;
  }
  return Number(
    await insert(
      `INSERT INTO leads (city_id, name, phone, lead_type, source, budget, property_type, location, notes, assigned_to, next_follow_up)
       VALUES (?,?,?,?,?,?,?,?,?,?, (CURRENT_DATE + 1))`,
      opts.cityId, opts.name, opts.phone, opts.type, opts.source, opts.budget ?? null, opts.propertyType ?? null, opts.location ?? null, opts.notes, await pickCrm(opts.cityId),
    ),
  );
}

// ---------- shortlist (SD-3) ----------
accountRouter.get("/shortlist", async (req, res) => {
  res.json(
    await all(
      `SELECT p.id, p.title, p.property_type AS type, p.area_sqft AS area, p.price, p.status, l.name AS locality, c.name AS city,
              (SELECT url FROM media m WHERE m.property_id = p.id ORDER BY m.is_cover DESC, m.id LIMIT 1) AS cover
         FROM shortlists s JOIN properties p ON p.id = s.property_id JOIN cities c ON c.id = p.city_id
         LEFT JOIN localities l ON l.id = p.locality_id WHERE s.user_id = ? ORDER BY s.created_at DESC`,
      req.user!.id,
    ),
  );
});
accountRouter.put("/shortlist/:propertyId", async (req, res) => {
  const pid = Number(req.params.propertyId);
  if (!await get("SELECT 1 FROM properties WHERE id = ? AND status = 'live'", pid)) throw new HttpError(404, "Listing not found");
  await run("INSERT INTO shortlists (user_id, property_id) VALUES (?,?) ON CONFLICT DO NOTHING", req.user!.id, pid);
  res.json({ shortlisted: true });
});
accountRouter.delete("/shortlist/:propertyId", async (req, res) => {
  await run("DELETE FROM shortlists WHERE user_id = ? AND property_id = ?", req.user!.id, Number(req.params.propertyId));
  res.json({ shortlisted: false });
});

// ---------- "I'm interested" (SD-4) ----------
accountRouter.post(
  "/enquiries",
  validate(z.object({ propertyId: z.number().int(), message: z.string().trim().max(500).optional() })),
  wrap(async (req, res) => {
    const u = req.user!;
    const prop = await get<any>("SELECT id, city_id, title FROM properties WHERE id = ? AND status = 'live'", req.body.propertyId);
    if (!prop) throw new HttpError(404, "Listing not found");
    const cust = await customerIdForUser(u.id);
    const existing = await get<{ id: number }>("SELECT id FROM enquiries WHERE customer_id = ? AND property_id = ?", cust, prop.id);
    if (existing) return res.json({ enquiryId: existing.id, alreadySent: true });

    const phone = (await get<{ phone: string | null }>("SELECT phone FROM users WHERE id = ?", u.id))!.phone;
    const result = await tx(async () => {
      const leadId = await leadFor({ cityId: prop.city_id, name: u.name, phone, type: "buyer", source: "website", notes: `Interested in: ${prop.title}. ${req.body.message ?? ""}`.trim() });
      const enquiryId = Number(
        await insert("INSERT INTO enquiries (city_id, customer_id, property_id, lead_id, message) VALUES (?,?,?,?,?)", prop.city_id, cust, prop.id, leadId, req.body.message ?? null),
      );
      await run("INSERT INTO ownership_records (property_id, customer_id, relationship) VALUES (?,?, 'prospective_buyer') ON CONFLICT DO NOTHING", prop.id, cust);
      await run(
        `INSERT INTO deals (city_id, property_id, buyer_customer_id, seller_customer_id, stage, assigned_to)
         VALUES (?,?,?, (SELECT customer_id FROM ownership_records WHERE property_id=? AND relationship IN ('owner','seller') ORDER BY id DESC LIMIT 1), 'interest',
                 (SELECT assigned_to FROM leads WHERE id=?))
         ON CONFLICT DO NOTHING`,
        prop.city_id, prop.id, cust, prop.id, leadId,
      );
      await run("INSERT INTO interactions (city_id, customer_id, lead_id, property_id, channel, notes, created_by) VALUES (?,?,?,?, 'note', ?, ?)", prop.city_id, cust, leadId, prop.id, "Showed interest on website", u.id);
      return enquiryId;
    });
    await audit({ req, action: "enquiry.create", entity: "property", entityId: prop.id });
    res.status(201).json({ enquiryId: result });
  }),
);

accountRouter.get("/enquiries", async (req, res) => {
  const cust = await customerIdForUser(req.user!.id);
  res.json(
    await all(
      `SELECT e.id, e.created_at AS createdAt, p.id AS propertyId, p.title, p.price, d.stage, d.documents_unlocked AS documentsUnlocked,
              (SELECT url FROM media m WHERE m.property_id = p.id ORDER BY m.is_cover DESC, m.id LIMIT 1) AS cover
         FROM enquiries e JOIN properties p ON p.id = e.property_id
         LEFT JOIN deals d ON d.property_id = e.property_id AND d.buyer_customer_id = e.customer_id
        WHERE e.customer_id = ? ORDER BY e.id DESC`,
      cust,
    ),
  );
});

// ---------- "Tell us what you want" (SD-5) ----------
/** The signed-in user's own requirements (newest first). */
accountRouter.get("/requirements", async (req, res) => {
  const cust = await customerIdForUser(req.user!.id);
  res.json(
    await all(
      `SELECT id, property_type AS "propertyType", purpose, locality, budget_min AS "budgetMin", budget_max AS "budgetMax",
              area_min AS "areaMin", notes, created_at AS "createdAt"
         FROM requirements WHERE customer_id = ? ORDER BY id DESC`,
      cust,
    ),
  );
});

accountRouter.post(
  "/requirements",
  validate(
    z.object({
      propertyType: z.enum(PROPERTY_TYPES).optional(),
      purpose: z.enum(PURPOSES).default("sale"),
      locality: z.string().trim().max(80).optional(),
      budgetMin: z.number().int().nonnegative().optional(),
      budgetMax: z.number().int().nonnegative().optional(),
      areaMin: z.number().nonnegative().optional(),
      notes: z.string().trim().max(1000).optional(),
    }),
  ),
  wrap(async (req, res) => {
    const u = req.user!;
    const b = req.body;
    const cityId = await cityOf(u.id);
    const cust = await customerIdForUser(u.id);
    const phone = (await get<{ phone: string | null }>("SELECT phone FROM users WHERE id = ?", u.id))!.phone;
    const id = await tx(async () => {
      const leadId = await leadFor({
        cityId, name: u.name, phone, type: "buyer", source: "website", budget: b.budgetMax ?? null, propertyType: b.propertyType ?? null, location: b.locality ?? null,
        notes: `Requirement: ${b.propertyType ?? "any"} ${b.purpose} in ${b.locality ?? "any locality"}, budget ${b.budgetMin ?? 0} to ${b.budgetMax ?? "n/a"}, min size ${b.areaMin ?? "n/a"} sq ft. ${b.notes ?? ""}`.trim(),
      });
      return Number(
        await insert(
          `INSERT INTO requirements (city_id, customer_id, lead_id, property_type, purpose, locality, budget_min, budget_max, area_min, notes)
           VALUES (?,?,?,?,?,?,?,?,?,?)`,
          cityId, cust, leadId, b.propertyType ?? null, b.purpose, b.locality ?? null, b.budgetMin ?? null, b.budgetMax ?? null, b.areaMin ?? null, b.notes ?? null,
        ),
      );
    });
    res.status(201).json({ requirementId: id });
  }),
);

// ---------- "Post your property" (PR-1) ----------
const postSchema = z.object({
  iAm: z.enum(["owner", "broker", "builder", "gpa_holder"]).default("owner"),
  propertyType: z.enum(PROPERTY_TYPES),
  purpose: z.enum(PURPOSES).default("sale"),
  localityId: z.number().int().optional(),
  locality: z.string().trim().max(80).optional(),
  areaSqft: z.number().positive().optional(),
  widthFt: z.number().positive().max(10000).optional(),
  lengthFt: z.number().positive().max(10000).optional(),
  price: z.number().int().positive().optional(),
  address: z.string().trim().max(250).optional(),
  description: z.string().trim().max(1000).optional(),
});
accountRouter.post(
  "/properties",
  validate(postSchema),
  wrap(async (req, res) => {
    const u = req.user!;
    const b = req.body as z.infer<typeof postSchema>;
    const cityId = await cityOf(u.id);
    const cust = await customerIdForUser(u.id);
    const phone = (await get<{ phone: string | null }>("SELECT phone FROM users WHERE id = ?", u.id))!.phone;
    const locName = b.localityId ? (await get<{ name: string }>("SELECT name FROM localities WHERE id = ?", b.localityId))?.name : b.locality;
    const title = `${b.propertyType.replace("_", " ")} in ${locName ?? "Mysore"}`.replace(/^./, (c) => c.toUpperCase());

    const id = await tx(async () => {
      const pid = Number(
        await insert(
          `INSERT INTO properties (city_id, locality_id, title, property_type, purpose, address, area_sqft, width_ft, length_ft, price, description, status, submitted_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?, 'submitted', ?)`,
          cityId, b.localityId ?? null, title, b.propertyType, b.purpose, b.address ?? locName ?? null, b.areaSqft ?? null, b.widthFt ?? null, b.lengthFt ?? null,
          b.price ?? null, b.description ?? null, u.id,
        ),
      );
      const rel = b.iAm === "owner" ? "owner" : b.iAm === "builder" ? "developer" : b.iAm;
      await run("INSERT INTO ownership_records (property_id, customer_id, relationship, note) VALUES (?,?,?,?)", pid, cust, rel, `Submitted via website as ${b.iAm}`);
      await leadFor({ cityId, name: u.name, phone, type: "seller", source: b.iAm === "broker" ? "broker" : "website", notes: `Posted property #${pid}: ${title}`, budget: b.price ?? null, propertyType: b.propertyType, location: locName ?? null });
      await createWorkflowForProperty(pid);
      return pid;
    });
    await audit({ req, action: "property.submit", entity: "property", entityId: id });
    res.status(201).json({ propertyId: id });
  }),
);

accountRouter.get("/my-properties", async (req, res) => {
  const cust = await customerIdForUser(req.user!.id);
  res.json(
    await all(
      `SELECT p.id, p.title, p.status, p.price, p.created_at AS createdAt
         FROM properties p JOIN ownership_records o ON o.property_id = p.id
        WHERE o.customer_id = ? AND o.relationship IN ('owner','seller','broker','developer','builder','gpa_holder') GROUP BY p.id ORDER BY p.id DESC`,
      cust,
    ),
  );
});

// ---------- Digilocker for buyers: only after staff unlock (DL-4) ----------
async function canOpenVault(userId: number, role: string, propertyId: number): Promise<boolean> {
  if (VAULT_ROLES.includes(role as any)) return true;
  return Boolean(
    await get(
      `SELECT 1 FROM deals d JOIN customers c ON c.id = d.buyer_customer_id
        WHERE d.property_id = ? AND c.user_id = ? AND d.documents_unlocked = 1`,
      propertyId, userId,
    ),
  );
}

accountRouter.get("/properties/:id/vault", async (req, res) => {
  const pid = Number(req.params.id);
  if (!(await canOpenVault(req.user!.id, req.user!.role, pid))) throw new HttpError(403, "Pay the refundable token advance to unlock these documents");
  const documents = await all("SELECT id, category, original_name AS name, mime_type AS mimeType, created_at AS createdAt FROM documents WHERE property_id = ? ORDER BY category", pid);
  const opinion = await get("SELECT verdict, summary, updated_at AS updatedAt FROM legal_opinions WHERE property_id = ?", pid);
  res.json({ documents, legalOpinion: opinion ?? null });
});

/** Streams a document file and records who opened it (DL-5). */
accountRouter.get("/documents/:id/download", async (req, res) => {
  const doc = await get<any>("SELECT * FROM documents WHERE id = ?", Number(req.params.id));
  if (!doc) throw new HttpError(404, "Document not found");
  if (!(await canOpenVault(req.user!.id, req.user!.role, doc.property_id))) throw new HttpError(403, "Documents are locked for this property");
  await run("INSERT INTO document_access_log (document_id, user_id, action, ip) VALUES (?,?, 'download', ?)", doc.id, req.user!.id, req.ip);
  const file = path.join(env.uploadDir, "private", doc.stored_name);
  if (!fs.existsSync(file)) throw new HttpError(404, "This is a demo record without an uploaded file");
  res.download(file, doc.original_name);
});
