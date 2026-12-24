import type { Request } from "express";
import { z } from "zod";
import { get, insert, run, tx } from "../db/connection.js";
import { env } from "../config/env.js";
import { PROPERTY_TYPES, PURPOSES, RELATIONSHIPS } from "../config/constants.js";
import { HttpError } from "../middleware/errorHandler.js";
import { audit } from "./audit.js";
import { createWorkflowForProperty } from "./workflow.js";

/** Bulk load of properties from a CSV file (admin only). See docs/03-api.md "CSV import". */

export const MAX_ROWS = 500;

export const COLUMNS = [
  "external_ref", "title", "property_type", "purpose", "city", "locality", "address",
  "area_sqft", "width_ft", "length_ft", "price", "facing", "khata", "approval", "layout_name",
  "description", "lat", "lng", "owner_name", "owner_phone", "owner_relationship",
] as const;
const REQUIRED = ["external_ref", "property_type", "price"];

export interface RowReport {
  row: number; // spreadsheet row number (the header is row 1)
  ref: string;
  status: "create" | "skip" | "error";
  title?: string;
  messages: string[];
}
export interface ImportResult {
  dryRun: boolean;
  committed: boolean;
  total: number;
  created: number;
  skipped: number;
  errorCount: number;
  ignoredColumns: string[];
  rows: RowReport[];
}

// ---------- Template ----------
const csvCell = (v: string | number) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function templateCsv(): string {
  const examples: (string | number)[][] = [
    ["EX-001", "Plot 12 in Vijayanagar", "plot", "sale", "Mysore", "Vijayanagar", "Vijayanagar 3rd Stage", "", 30, 40, 5400000, "East", "A khata", "MUDA approved", "Lake View Layout", "Corner site, 30 ft road", 12.3321, 76.6012, "Ramesh Kumar", "9845000011", "owner"],
    ["EX-002", "", "flat", "rent", "Mysore", "Hebbal", "", 1100, "", "", 18000, "North", "", "", "", "2 BHK, semi furnished", "", "", "", "", ""],
  ];
  return [COLUMNS.join(","), ...examples.map((r) => r.map(csvCell).join(","))].join("\r\n") + "\r\n";
}

// ---------- Parser ----------
/** RFC 4180 style: quoted cells, doubled quotes, newlines inside quotes. Handles a BOM and \r\n. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      out.push(row); row = [];
    } else cell += ch;
  }
  if (quoted) throw new HttpError(400, "The file has a quote that is never closed. Check the cells that contain quotes or commas.");
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---------- Row validation ----------
const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === "";
const str = (max: number) => z.preprocess((v) => (blank(v) ? undefined : String(v).trim()), z.string().max(max).optional());
const num = (what: string) =>
  z.preprocess(
    (v) => {
      if (blank(v)) return undefined;
      const n = Number(String(v).replace(/[₹,\s]/g, ""));
      return Number.isNaN(n) ? "x" : n;
    },
    z.number({ invalid_type_error: `${what} must be a number` }).positive(`${what} must be more than 0`).optional(),
  );
const key = (v: unknown) => (blank(v) ? undefined : String(v).trim().toLowerCase().replace(/[\s-]+/g, "_"));
const TYPE_ALIAS: Record<string, string> = { site: "plot", land: "plot", layout_plot: "plot", apartment: "flat", villa: "house", farm: "farm_land", farmland: "farm_land", shop: "commercial", office: "commercial" };
const phone = z.preprocess(
  (v) => {
    if (blank(v)) return undefined;
    let d = String(v).replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    return d;
  },
  z.string().regex(/^[6-9]\d{9}$/, "owner_phone must be a 10 digit mobile number").optional(),
);

const rowSchema = z
  .object({
    external_ref: z.preprocess((v) => (blank(v) ? undefined : String(v).trim()), z.string({ required_error: "external_ref is required" }).max(60)),
    title: str(150),
    property_type: z.preprocess((v) => { const k = key(v); return k ? TYPE_ALIAS[k] ?? k : undefined; }, z.enum(PROPERTY_TYPES, { errorMap: () => ({ message: `property_type must be one of ${PROPERTY_TYPES.join(", ")}` }) })),
    purpose: z.preprocess((v) => key(v) ?? "sale", z.enum(PURPOSES, { errorMap: () => ({ message: "purpose must be sale or rent" }) })),
    city: str(60),
    locality: str(80),
    address: str(250),
    area_sqft: num("area_sqft"),
    width_ft: num("width_ft"),
    length_ft: num("length_ft"),
    price: num("price").refine((n) => n !== undefined, "price is required"),
    facing: str(20),
    khata: str(40),
    approval: str(60),
    layout_name: str(80),
    description: str(1000),
    lat: z.preprocess((v) => (blank(v) ? undefined : Number(v)), z.number({ invalid_type_error: "lat must be a number" }).min(-90).max(90).optional()),
    lng: z.preprocess((v) => (blank(v) ? undefined : Number(v)), z.number({ invalid_type_error: "lng must be a number" }).min(-180).max(180).optional()),
    owner_name: str(80),
    owner_phone: phone,
    owner_relationship: z.preprocess((v) => key(v) ?? "owner", z.enum(RELATIONSHIPS, { errorMap: () => ({ message: `owner_relationship must be one of ${RELATIONSHIPS.join(", ")}` }) })),
  })
  .superRefine((r, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if ((r.width_ft === undefined) !== (r.length_ft === undefined)) bad("width_ft", "Give both width_ft and length_ft, or neither");
    if (r.area_sqft === undefined && (r.width_ft === undefined || r.length_ft === undefined)) bad("area_sqft", "Give area_sqft, or both width_ft and length_ft");
    if ((r.lat === undefined) !== (r.lng === undefined)) bad("lat", "Give both lat and lng, or neither");
    if (r.owner_name && !r.owner_phone) bad("owner_phone", "owner_phone is needed with owner_name");
    if (r.owner_phone && !r.owner_name) bad("owner_name", "owner_name is needed with owner_phone");
  });

class Rollback extends Error {}

// ---------- Import ----------
export async function importProperties(csv: string, opts: { dryRun: boolean; userId: number; req?: Request }): Promise<ImportResult> {
  const table = parseCsv(csv);
  if (table.length === 0) throw new HttpError(400, "The file is empty");
  const headers = table[0]!.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  const known = new Set<string>(COLUMNS);
  const ignoredColumns = headers.filter((h) => h && !known.has(h));
  const missing = REQUIRED.filter((c) => !headers.includes(c));
  if (missing.length) throw new HttpError(400, `Missing column(s): ${missing.join(", ")}. Download the template for the exact header row.`);
  const data = table.slice(1);
  if (data.length === 0) throw new HttpError(400, "The file has a header row but no properties");
  if (data.length > MAX_ROWS) throw new HttpError(400, `At most ${MAX_ROWS} properties per file (this one has ${data.length}). Split it into smaller files.`);

  const rows: RowReport[] = [];
  const seen = new Set<string>();
  const cityCache = new Map<string, number | null>();
  const localityCache = new Map<string, number | null>();

  const run1 = async (): Promise<void> => {
    for (let i = 0; i < data.length; i++) {
      const cells = data[i]!;
      const raw: Record<string, string> = {};
      headers.forEach((h, c) => { if (known.has(h)) raw[h] = cells[c] ?? ""; });
      const report: RowReport = { row: i + 2, ref: (raw.external_ref ?? "").trim(), status: "create", messages: [] };
      rows.push(report);

      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) {
        report.status = "error";
        report.messages = parsed.error.issues.map((is) => `${is.path.join(".") || "row"}: ${is.message}`);
        continue;
      }
      const r = parsed.data;
      const area = r.area_sqft ?? Math.round(r.width_ft! * r.length_ft! * 100) / 100;
      const price = Math.round(r.price!);

      if (seen.has(r.external_ref)) { report.status = "error"; report.messages.push("external_ref appears more than once in this file"); continue; }
      seen.add(r.external_ref);

      if (await get("SELECT id FROM properties WHERE external_ref = ?", r.external_ref)) {
        report.status = "skip";
        report.messages.push("Already imported earlier (same external_ref). Nothing changed.");
        continue;
      }

      const cityName = r.city ?? env.defaultCity;
      const cityKey = cityName.toLowerCase();
      if (!cityCache.has(cityKey)) cityCache.set(cityKey, (await get<{ id: number }>("SELECT id FROM cities WHERE lower(name) = ?", cityKey))?.id ?? null);
      const cityId = cityCache.get(cityKey) ?? null;
      if (cityId === null) { report.status = "error"; report.messages.push(`city: "${cityName}" is not set up. Add it under Admin > Masters first.`); continue; }

      let localityId: number | null = null;
      if (r.locality) {
        const lk = `${cityId}|${r.locality.toLowerCase()}`;
        if (!localityCache.has(lk)) localityCache.set(lk, (await get<{ id: number }>("SELECT id FROM localities WHERE city_id = ? AND lower(name) = ?", cityId, r.locality.toLowerCase()))?.id ?? null);
        localityId = localityCache.get(lk) ?? null;
        if (localityId === null) { report.status = "error"; report.messages.push(`locality: "${r.locality}" is not set up in ${cityName}. Add it under Admin > Masters first.`); continue; }
      }

      const title = r.title ?? `${r.property_type.replace("_", " ")} in ${r.locality ?? cityName}`.replace(/^./, (c) => c.toUpperCase());
      report.title = title;

      let projectId: number | null = null;
      if (r.layout_name) {
        projectId = (await get<{ id: number }>("SELECT id FROM projects WHERE city_id = ? AND lower(name) = ?", cityId, r.layout_name.toLowerCase()))?.id ?? null;
        if (projectId === null) projectId = Number(await insert("INSERT INTO projects (city_id, name) VALUES (?,?)", cityId, r.layout_name));
      }

      const id = Number(
        await insert(
          `INSERT INTO properties (external_ref, city_id, locality_id, project_id, title, property_type, purpose, address, area_sqft, width_ft, length_ft, price,
             facing, khata, approval, description, lat, lng, status, submitted_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'submitted', ?)`,
          r.external_ref, cityId, localityId, projectId, title, r.property_type, r.purpose, r.address ?? (r.locality ? `${r.locality}, ${cityName}` : cityName),
          area, r.width_ft ?? null, r.length_ft ?? null, price, r.facing ?? null, r.khata ?? null, r.approval ?? null, r.description ?? null,
          r.lat ?? null, r.lng ?? null, opts.userId,
        ),
      );

      if (r.owner_name && r.owner_phone) {
        let cust = (await get<{ id: number }>("SELECT id FROM customers WHERE phone = ?", r.owner_phone))?.id;
        if (!cust) cust = Number(await insert("INSERT INTO customers (city_id, name, phone) VALUES (?,?,?)", cityId, r.owner_name, r.owner_phone));
        await run("INSERT INTO ownership_records (property_id, customer_id, relationship, note) VALUES (?,?,?,?)", id, cust, r.owner_relationship, "Imported from CSV");
      }
      await createWorkflowForProperty(id);
      await audit({ req: opts.req, userId: opts.userId, action: "property.import", entity: "property", entityId: id, after: { external_ref: r.external_ref } });
    }
    if (opts.dryRun || rows.some((x) => x.status === "error")) throw new Rollback();
  };

  let committed = true;
  try {
    await tx(run1);
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
    committed = false;
  }

  const result: ImportResult = {
    dryRun: opts.dryRun,
    committed,
    total: rows.length,
    created: rows.filter((x) => x.status === "create").length,
    skipped: rows.filter((x) => x.status === "skip").length,
    errorCount: rows.filter((x) => x.status === "error").length,
    ignoredColumns,
    rows,
  };
  await audit({
    req: opts.req,
    userId: opts.userId,
    action: opts.dryRun ? "property.import.preview" : committed ? "property.import.run" : "property.import.rejected",
    after: { total: result.total, created: result.created, skipped: result.skipped, errors: result.errorCount },
  });
  return result;
}
