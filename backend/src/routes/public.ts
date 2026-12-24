import { Router } from "express";
import { z } from "zod";
import { all, get } from "../db/connection.js";
import { optionalAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { HttpError } from "../middleware/errorHandler.js";
import { PROPERTY_TYPES, PURPOSES } from "../config/constants.js";

/** Public, read-only API used by the buyer-facing website (SD-1, SD-2, PR-6). */
export const publicRouter = Router();
publicRouter.use(optionalAuth);

publicRouter.get("/meta", async (_req, res) => {
  res.json({
    cities: await all("SELECT id, name, state, lat, lng FROM cities WHERE active = 1 ORDER BY name"),
    localities: await all("SELECT id, city_id AS cityId, name FROM localities ORDER BY name"),
    propertyTypes: PROPERTY_TYPES,
    purposes: PURPOSES,
  });
});

const searchSchema = z.object({
  city: z.coerce.number().int().optional(),
  type: z.enum(PROPERTY_TYPES).optional(),
  purpose: z.enum(PURPOSES).optional(),
  locality: z.coerce.number().int().optional(),
  minPrice: z.coerce.number().optional(),
  maxPrice: z.coerce.number().optional(),
  minArea: z.coerce.number().optional(),
  maxArea: z.coerce.number().optional(),
  q: z.string().trim().max(80).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "area_desc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

const LIST_SELECT = `
  SELECT p.id, p.title, p.property_type AS type, p.purpose, p.area_sqft AS area, p.width_ft AS widthFt, p.length_ft AS lengthFt, p.price, p.facing, p.khata, p.approval,
         p.lat, p.lng, p.status, p.project_id AS projectId, c.name AS city, l.name AS locality,
         (SELECT url FROM media m WHERE m.property_id = p.id ORDER BY m.is_cover DESC, m.id LIMIT 1) AS cover,
         CASE WHEN p.area_sqft > 0 AND p.purpose = 'sale' THEN CAST(p.price / p.area_sqft AS INTEGER) END AS pricePerSqft
    FROM properties p
    JOIN cities c ON c.id = p.city_id
    LEFT JOIN localities l ON l.id = p.locality_id`;

publicRouter.get("/properties", validate(searchSchema, "query"), async (req, res) => {
  const f = req.query as unknown as z.infer<typeof searchSchema>;
  // Only live listings are public (PR-5)
  const where: string[] = ["p.status = 'live'"];
  const params: unknown[] = [];
  const add = (cond: string, v: unknown) => {
    where.push(cond);
    params.push(v);
  };
  if (f.city) add("p.city_id = ?", f.city);
  if (f.type) add("p.property_type = ?", f.type);
  if (f.purpose) add("p.purpose = ?", f.purpose);
  if (f.locality) add("p.locality_id = ?", f.locality);
  if (f.minPrice) add("p.price >= ?", f.minPrice);
  if (f.maxPrice) add("p.price <= ?", f.maxPrice);
  if (f.minArea) add("p.area_sqft >= ?", f.minArea);
  if (f.maxArea) add("p.area_sqft <= ?", f.maxArea);
  if (f.q) {
    where.push("(p.title ILIKE ? OR l.name ILIKE ? OR p.address ILIKE ?)");
    params.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`);
  }
  const order = { newest: "p.live_at DESC, p.id DESC", price_asc: "p.price ASC", price_desc: "p.price DESC", area_desc: "p.area_sqft DESC" }[f.sort];
  const whereSql = where.join(" AND ");
  const total = (await get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM properties p LEFT JOIN localities l ON l.id = p.locality_id WHERE ${whereSql}`,
    ...params,
  ))!.n;
  const items = await all(`${LIST_SELECT} WHERE ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, f.pageSize, (f.page - 1) * f.pageSize);
  res.json({ items, total, page: f.page, pageSize: f.pageSize });
});

publicRouter.get("/properties/:id", async (req, res) => {
  const id = Number(req.params.id);
  const p = await get<any>(`${LIST_SELECT} WHERE p.id = ?`, id);
  // Non-live listings are only visible to staff (PR-5)
  const isStaff = req.user && !["buyer", "seller", "broker", "developer"].includes(req.user.role);
  if (!p || (p.status !== "live" && !isStaff)) throw new HttpError(404, "Listing not found");

  const full = await get<any>("SELECT description, address FROM properties WHERE id = ?", id);
  const media = await all("SELECT id, media_type AS type, url FROM media WHERE property_id = ? ORDER BY is_cover DESC, id", id);
  const checks = await all<{ step_key: string; status: string }>(
    "SELECT step_key, status FROM tasks WHERE property_id = ? AND step_key IN ('field_visit','legal_check','management_approval')",
    id,
  );
  const done = (k: string) => checks.find((c) => c.step_key === k)?.status === "done";
  const project = p.projectId
    ? await get<any>("SELECT id, name, approval_authority AS approvalAuthority, rera_number AS reraNumber, description FROM projects WHERE id = ?", p.projectId)
    : null;
  const units = p.projectId
    ? await all(
        `SELECT id, title, area_sqft AS area, facing, price, status FROM properties
          WHERE project_id = ? AND status IN ('live','sold') ORDER BY id`,
        p.projectId,
      )
    : [];
  const opinion = await get<any>("SELECT verdict, summary FROM legal_opinions WHERE property_id = ?", id);

  // Documents + legal opinion text stay locked until staff unlock (DL-4)
  let vaultUnlocked = Boolean(isStaff);
  if (req.user && !vaultUnlocked) {
    vaultUnlocked = Boolean(
      await get(
        `SELECT 1 FROM deals d JOIN customers c ON c.id = d.buyer_customer_id
          WHERE d.property_id = ? AND c.user_id = ? AND d.documents_unlocked = 1`,
        id,
        req.user.id,
      ),
    );
  }
  const shortlisted = req.user ? Boolean(await get("SELECT 1 FROM shortlists WHERE user_id = ? AND property_id = ?", req.user.id, id)) : false;

  res.json({
    ...p,
    description: full.description,
    address: vaultUnlocked ? full.address : undefined,
    media,
    project,
    units,
    verification: {
      fieldAssessment: done("field_visit"),
      legalOpinion: done("legal_check"),
      managementApproval: done("management_approval") || p.status === "live",
      legalVerdict: opinion?.verdict ?? null,
    },
    vaultUnlocked,
    shortlisted,
  });
});

/** Home page numbers. */
publicRouter.get("/stats", async (_req, res) => {
  const byCity = await all("SELECT c.name AS city, COUNT(*) AS live FROM properties p JOIN cities c ON c.id = p.city_id WHERE p.status='live' GROUP BY c.name");
  res.json({ byCity, plotsVerified: (await get<{ n: number }>("SELECT COUNT(*) AS n FROM properties WHERE status='live' AND property_type='plot'"))!.n });
});
