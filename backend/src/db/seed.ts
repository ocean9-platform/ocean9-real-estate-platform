import bcrypt from "bcryptjs";
import { insert, get, run, tx, closeDb } from "./connection.js";
import { migrate } from "./migrate.js";
import { createWorkflowForProperty, completeTask } from "../services/workflow.js";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * Demo + master data. Re-runnable: masters use INSERT OR IGNORE.
 * Staff password for all demo staff accounts: Ocean@9demo
 */
export const DEMO_PASSWORD = "Ocean@9demo";

// Demo photos live in frontend/public/demo so they work offline (served by the website itself).
const PHOTOS = [
  "/demo/photo-0.jpg", // open land
  "/demo/photo-1.jpg", // house
  "/demo/photo-2.jpg", // villa
  "/demo/photo-3.jpg", // apartments
  "/demo/photo-4.jpg", // farm
  "/demo/photo-5.jpg", // commercial
];

export async function masters(): Promise<void> {
  const cities = [
    ["Mysore", "Karnataka", 12.2958, 76.6394],
    ["Bengaluru", "Karnataka", 12.9716, 77.5946],
  ] as const;
  for (const [n, s, lat, lng] of cities) {
    await run("INSERT INTO cities (name,state,lat,lng) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", n, s, lat, lng);
  }
  const mysore = (await get<{ id: number }>("SELECT id FROM cities WHERE name='Mysore'"))!.id;
  const blr = (await get<{ id: number }>("SELECT id FROM cities WHERE name='Bengaluru'"))!.id;
  const locs: [number, string, number, number][] = [
    [mysore, "Vijayanagar", 12.3375, 76.6068],
    [mysore, "Hebbal", 12.3668, 76.6199],
    [mysore, "Kuvempunagar", 12.2903, 76.6249],
    [mysore, "Bogadi", 12.3062, 76.5936],
    [mysore, "Jayapura", 12.1859, 76.6623],
    [mysore, "Srirampura", 12.3366, 76.6228],
    [blr, "Whitefield", 12.9698, 77.75],
    [blr, "Devanahalli", 13.2468, 77.7137],
  ];
  for (const [c, n, lat, lng] of locs) {
    await run("INSERT INTO localities (city_id,name,lat,lng) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", c, n, lat, lng);
  }

  // Fixed Phase 1 workflow: position = order, same position = parallel (WF-1, WF-5)
  const steps: [string, string, number, string | null, string, number, number][] = [
    ["submission", "Property submitted", 1, null, "seller", 0, 0],
    ["front_office", "Front office: gather details and documents", 2, null, "crm", 0, 2],
    ["field_visit", "Field visit and findings", 3, "verification", "agent", 0, 4],
    ["legal_check", "Ownership check and legal opinion", 3, "verification", "legal", 0, 5],
    ["media_capture", "Photos and videos", 3, "verification", "media", 0, 4],
    ["management_approval", "Management approval", 4, null, "management", 0, 2],
  ];
  for (const t of ["plot", "house", "flat", "farm_land", "commercial", "industrial"]) {
    for (const [key, title, pos, grp, role, opt, days] of steps) {
      await run(
        `INSERT INTO workflow_steps (property_type, step_key, title, position, parallel_group, assignee_role, optional, deadline_days)
         VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT DO NOTHING`,
        t, key, title, pos, grp, role, opt, days,
      );
    }
  }

  // Document checklist per property type (DL-2). Confirm final lists with the legal team.
  const common = ["Sale deed / title deed", "Encumbrance certificate", "Khata certificate", "Latest tax paid receipt", "Owner ID proof"];
  const extra: Record<string, string[]> = {
    plot: ["Layout approval", "Conversion order", "Survey sketch"],
    house: ["Building plan approval", "Completion certificate", "Electricity and water bills"],
    flat: ["Building plan approval", "Completion certificate", "Society NOC", "Share certificate"],
    farm_land: ["RTC (Pahani)", "Mutation extract", "Survey sketch"],
    commercial: ["Building plan approval", "Trade licence", "Completion certificate"],
    industrial: ["Industrial area allotment letter", "Pollution board NOC", "Survey sketch"],
  };
  for (const t of Object.keys(extra)) {
    for (const c of [...common, ...extra[t]]) {
      await run("INSERT INTO document_checklists (property_type, category) VALUES (?,?) ON CONFLICT DO NOTHING", t, c);
    }
  }
}

async function user(name: string, role: string, email: string | null, phone: string | null, cityId: number | null, tier = "regular", team?: string): Promise<number> {
  const hash = email ? bcrypt.hashSync(DEMO_PASSWORD, 10) : null;
  const existing = await get<{ id: number }>("SELECT id FROM users WHERE (email IS NOT NULL AND email = ?) OR (phone IS NOT NULL AND phone = ?)", email, phone);
  if (existing) return existing.id;
  return Number(
    await insert(
      "INSERT INTO users (name, role, email, phone, password_hash, city_id, tier, team, consent_at) VALUES (?,?,?,?,?,?,?,?,now())",
      name, role, email, phone, hash, cityId, tier, team ?? null,
    ),
  );
}

async function customerFor(userId: number | null, cityId: number, name: string, phone: string): Promise<number> {
  const ex = await get<{ id: number }>("SELECT id FROM customers WHERE phone = ?", phone);
  if (ex) return ex.id;
  return Number(await insert("INSERT INTO customers (user_id, city_id, name, phone) VALUES (?,?,?,?)", userId, cityId, name, phone));
}

export async function seed(): Promise<void> {
  await migrate();
  await tx(async () => {
    await masters();
    const mysore = (await get<{ id: number }>("SELECT id FROM cities WHERE name='Mysore'"))!.id;
    const loc = async (n: string) => (await get<{ id: number; lat: number; lng: number }>("SELECT id, lat, lng FROM localities WHERE name=?", n))!;

    // Staff (email + password)
    await user("Asha Rao (Admin)", "admin", "admin@ocean9.in", null, null, "regular", "Admin");
    await user("Vikram Shetty (Management)", "management", "manager@ocean9.in", null, null, "regular", "Management");
    await user("Meena Kumar (CRM)", "crm", "crm@ocean9.in", null, mysore, "regular", "Front office");
    await user("Ravi Gowda (CRM)", "crm", "crm2@ocean9.in", null, mysore, "regular", "Front office");
    await user("Suresh Naik (Agent)", "agent", "agent@ocean9.in", null, mysore, "regular", "Field");
    await user("Anil Prasad (Agent)", "agent", "agent2@ocean9.in", null, mysore, "regular", "Field");
    await user("Adv. Lakshmi Iyer (Legal)", "legal", "legal@ocean9.in", null, mysore, "regular", "Legal");
    await user("Deepa Nair (Media)", "media", "media@ocean9.in", null, mysore, "regular", "Media");

    // Public users (phone + OTP)
    const sellerU = await user("Ramesh Hegde", "seller", null, "9845000001", mysore);
    const buyerU = await user("Priya Sharma", "buyer", null, "9845000002", mysore, "gold");
    await user("Kiran Builders", "developer", null, "9845000003", mysore);
    await user("Mohan Realty", "broker", null, "9845000004", mysore);
    const sellerC = await customerFor(sellerU, mysore, "Ramesh Hegde", "9845000001");
    const buyerC = await customerFor(buyerU, mysore, "Priya Sharma", "9845000002");

    if ((await get<{ n: number }>("SELECT COUNT(*) AS n FROM properties"))!.n > 0) return; // demo data only once

    const agentId = (await get<{ id: number }>("SELECT id FROM users WHERE email='agent@ocean9.in'"))!.id;
    const legalId = (await get<{ id: number }>("SELECT id FROM users WHERE email='legal@ocean9.in'"))!.id;

    // Layout project (plot layout screen in the designs)
    const projectId = Number(
      await insert(
        "INSERT INTO projects (city_id, name, developer_customer_id, approval_authority, rera_number, description) VALUES (?,?,?,?,?,?)",
        mysore, "Lake View Layout", sellerC, "MUDA", "PRM/KA/RERA/1251/DEMO", "BDA-style approved layout near the ring road.",
      ),
    );

    // [title, type, locality, city, area sq ft, price (rent = per month), photo, facing, khata, approval, project, purpose]
    type P = [string, string, string, string, number, number, number, string | null, string | null, string | null, number | null, ("sale" | "rent")?];
    const live: P[] = [
      ["Lake View Layout - Plot 12", "plot", "Vijayanagar", "Mysore", 1200, 5400000, 0, "East", "A khata", "MUDA approved", projectId],
      ["Lake View Layout - Plot 14", "plot", "Vijayanagar", "Mysore", 1500, 6900000, 0, "North", "A khata", "MUDA approved", projectId],
      ["Lake View Layout - Plot 21", "plot", "Vijayanagar", "Mysore", 2400, 11200000, 0, "West", "A khata", "MUDA approved", projectId],
      ["3 BHK independent house", "house", "Kuvempunagar", "Mysore", 2000, 14500000, 1, "East", null, null, null],
      ["Premium 2 BHK apartment", "flat", "Hebbal", "Mysore", 1150, 6800000, 3, "North", null, null, null],
      ["2 acre coconut farm", "farm_land", "Jayapura", "Mysore", 87120, 18500000, 4, null, "RTC clear", null, null],
      ["Corner commercial shop", "commercial", "Srirampura", "Mysore", 800, 9500000, 5, null, null, null, null],
      ["Residential plot near ring road", "plot", "Bogadi", "Mysore", 1800, 7200000, 0, "South", "A khata", "MUDA approved", null],
      ["4 BHK villa with garden", "house", "Vijayanagar", "Mysore", 3200, 31500000, 2, "East", null, null, null],
      ["30x40 site near Outer Ring Road", "plot", "Hebbal", "Mysore", 1200, 4800000, 0, "North", "A khata", "MUDA approved", null],
      ["2 BHK flat for rent", "flat", "Kuvempunagar", "Mysore", 1100, 18000, 3, "East", null, null, null, "rent"],
      ["Independent house for rent", "house", "Bogadi", "Mysore", 1800, 28000, 1, "North", null, null, null, "rent"],
      ["Office space for rent", "commercial", "Srirampura", "Mysore", 900, 45000, 5, null, null, null, null, "rent"],
      ["1 BHK studio for rent", "flat", "Hebbal", "Mysore", 600, 11000, 3, "West", null, null, null, "rent"],
    ];
    // Width x length in feet (width x length = area). Flats and farm land have no plot shape, so they are left out.
    const SIZE: Record<string, [number, number]> = {
      "Lake View Layout - Plot 12": [30, 40],
      "Lake View Layout - Plot 14": [30, 50],
      "Lake View Layout - Plot 21": [40, 60],
      "Residential plot near ring road": [30, 60],
      "30x40 site near Outer Ring Road": [30, 40],
      "3 BHK independent house": [40, 50],
      "4 BHK villa with garden": [40, 80],
      "Corner commercial shop": [20, 40],
      "Independent house for rent": [30, 60],
    };
    const propIds: number[] = [];
    for (const [title, type, locality, , area, price, photo, facing, khata, approval, project, purpose = "sale"] of live) {
      const l = await loc(locality);
      const [widthFt, lengthFt] = SIZE[title] ?? [null, null];
      const id = Number(
        await insert(
          `INSERT INTO properties (city_id, locality_id, project_id, title, property_type, purpose, address, area_sqft, width_ft, length_ft, price, facing, khata, approval,
             description, lat, lng, status, submitted_by, live_at)
           VALUES (?,?,?,?,?,?, ?,?,?,?,?,?,?,?,?,?,?, 'live', ?, now())`,
          mysore, l.id, project, title, type, purpose, `${locality}, Mysore`, area, widthFt, lengthFt, price, facing, khata, approval,
          `Field-checked and legally vetted ${type.replace("_", " ")} in ${locality}, Mysore. Clear title, documents verified by our legal team.`,
          l.lat + (Math.random() - 0.5) * 0.01, l.lng + (Math.random() - 0.5) * 0.01, sellerU,
        ),
      );
      propIds.push(id);
      await run("INSERT INTO media (property_id, media_type, url, is_cover, uploaded_by) VALUES (?, 'photo', ?, 1, ?)", id, PHOTOS[photo], agentId);
      await run("INSERT INTO media (property_id, media_type, url, uploaded_by) VALUES (?, 'photo', ?, ?)", id, PHOTOS[(photo + 1) % PHOTOS.length], agentId);
      await run("INSERT INTO ownership_records (property_id, customer_id, relationship) VALUES (?,?, 'owner')", id, sellerC);
      // completed verification tasks
      await createWorkflowForProperty(id);
      await run("UPDATE tasks SET status='done', completed_at=now(), assignee_id = CASE assignee_role WHEN 'agent' THEN ? WHEN 'legal' THEN ? ELSE assignee_id END WHERE property_id=?", agentId, legalId, id);
      const lo = await run(
        "INSERT INTO legal_opinions (property_id, author_id, summary, verdict) VALUES (?,?,?, 'clear')",
        id, legalId, "Title traced for 30 years. No encumbrance or litigation found. Seller has clear and marketable title.",
      );
      void lo;
      for (const cat of ["Sale deed / title deed", "Encumbrance certificate", "Khata certificate"]) {
        await run(
          "INSERT INTO documents (property_id, city_id, category, original_name, stored_name, mime_type, size_bytes, uploaded_by) VALUES (?,?,?,?,?,?,?,?)",
          id, mysore, cat, `${cat}.pdf`, "demo-placeholder", "application/pdf", 0, agentId,
        );
      }
    }

    // One property still in verification (matches the verification screen in the designs)
    const l = await loc("Hebbal");
    const pending = Number(
      await insert(
        `INSERT INTO properties (city_id, locality_id, title, property_type, purpose, address, area_sqft, price, status, submitted_by)
         VALUES (?,?,?,?, 'sale', ?,?,?, 'submitted', ?)`,
        mysore, l.id, "40x60 site in Hebbal", "plot", "Hebbal, Mysore", 2400, 12000000, sellerU,
      ),
    );
    await run("INSERT INTO ownership_records (property_id, customer_id, relationship) VALUES (?,?, 'owner')", pending, sellerC);
    await createWorkflowForProperty(pending);
    const fo = (await get<{ id: number }>("SELECT id FROM tasks WHERE property_id=? AND step_key='front_office'", pending))!;
    await completeTask(fo.id, "Seller confirmed. Sale deed and khata received. Encumbrance certificate pending.");

    // Leads in each status
    const crm = (await get<{ id: number }>("SELECT id FROM users WHERE email='crm@ocean9.in'"))!.id;
    const leads: [string, string, string, string, string, number, string][] = [
      ["Suma Reddy", "buyer", "direct", "9900000001", "new", 6000000, "plot"],
      ["Harish Patel", "seller", "referral", "9900000002", "contacted", 9000000, "house"],
      ["Nandini Das", "buyer", "campaign", "9900000003", "qualified", 15000000, "house"],
      ["Gopal Rao", "buyer", "broker", "9900000004", "new", 5000000, "plot"],
      ["Lata Menon", "seller", "social", "9900000005", "contacted", 7500000, "flat"],
    ];
    for (const [name, type, source, phone, status, budget, pt] of leads) {
      await run(
        `INSERT INTO leads (city_id, name, phone, lead_type, source, status, budget, property_type, assigned_to, next_follow_up)
         VALUES (?,?,?,?,?,?,?,?,?, (CURRENT_DATE + 2))`,
        mysore, name, phone, type, source, status, budget, pt, crm,
      );
    }

    // A deal in progress for the demo buyer
    const enq = propIds[0];
    await run("INSERT INTO enquiries (city_id, customer_id, property_id, message) VALUES (?,?,?,?)", mysore, buyerC, enq, "Interested. Please share the layout plan.");
    const dealId = Number(
      await insert(
        "INSERT INTO deals (city_id, property_id, buyer_customer_id, seller_customer_id, stage, assigned_to) VALUES (?,?,?,?, 'token_advance', ?)",
        mysore, enq, buyerC, sellerC, crm,
      ),
    );
    await run("INSERT INTO token_payments (deal_id, amount, mode, reference, status) VALUES (?,?,?,?, 'received')", dealId, 100000, "bank_transfer", "UTR-DEMO-1001");
    await run("UPDATE customers SET vetting_identity=1, vetting_seriousness=1 WHERE id=?", buyerC);
    await run("INSERT INTO interactions (city_id, customer_id, property_id, channel, notes, created_by) VALUES (?,?,?, 'call', 'Called buyer, confirmed budget and site visit on Saturday.', ?)", mysore, buyerC, enq, crm);
  });
  console.log(`Seed complete. Staff login password: ${DEMO_PASSWORD}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await seed();
  await closeDb();
}
