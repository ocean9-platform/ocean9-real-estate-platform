import { Router } from "express";
import { z } from "zod";
import { all, get, run, tx } from "../../db/connection.js";
import { requireRole, cityScope } from "../../middleware/roles.js";
import { validate } from "../../middleware/validate.js";
import { HttpError, wrap } from "../../middleware/errorHandler.js";
import { DEAL_STAGES, TITLE_TRANSFER_DAYS } from "../../config/constants.js";
import { env } from "../../config/env.js";
import { audit } from "../../services/audit.js";

export const dealsRouter = Router();
const staff = requireRole("crm", "admin", "management");

dealsRouter.get("/", staff, async (req, res) => {
  const sc = cityScope(req, "d.city_id");
  res.json(
    await all(
      `SELECT d.id, d.stage, d.agreed_price AS agreedPrice, d.documents_unlocked AS documentsUnlocked, d.title_transfer_due AS titleTransferDue,
              p.id AS propertyId, p.title AS propertyTitle, p.price, b.id AS buyerId, b.name AS buyerName, s.name AS sellerName,
              u.name AS assignedName, d.updated_at AS updatedAt,
              (SELECT COALESCE(SUM(amount),0) FROM token_payments t WHERE t.deal_id = d.id) AS tokenAmount,
              b.vetting_identity + b.vetting_seriousness + b.vetting_financial AS vettingScore
         FROM deals d JOIN properties p ON p.id = d.property_id JOIN customers b ON b.id = d.buyer_customer_id
         LEFT JOIN customers s ON s.id = d.seller_customer_id LEFT JOIN users u ON u.id = d.assigned_to
        WHERE ${sc.sql} ORDER BY d.updated_at DESC LIMIT 300`,
      ...sc.params,
    ),
  );
});

dealsRouter.get("/:id", staff, async (req, res) => {
  const id = Number(req.params.id);
  const deal = await get<any>(
    `SELECT d.*, p.title AS property_title, b.name AS buyer_name, b.phone AS buyer_phone, s.name AS seller_name, s.phone AS seller_phone,
            b.vetting_identity, b.vetting_seriousness, b.vetting_financial
       FROM deals d JOIN properties p ON p.id = d.property_id JOIN customers b ON b.id = d.buyer_customer_id LEFT JOIN customers s ON s.id = d.seller_customer_id WHERE d.id = ?`,
    id,
  );
  if (!deal) throw new HttpError(404, "Deal not found");
  const tokens = await all("SELECT * FROM token_payments WHERE deal_id = ? ORDER BY id DESC", id);
  res.json({ deal, tokens, retentionPercent: env.tokenRetentionPercent });
});

/** TX-1/TX-4: move the deal between stages. Registration starts the 60-day title transfer clock (TX-5). */
dealsRouter.patch(
  "/:id",
  staff,
  validate(
    z.object({
      stage: z.enum(DEAL_STAGES).optional(),
      agreedPrice: z.number().int().positive().optional(),
      agreementDate: z.string().optional(),
      registrationDate: z.string().optional(),
      notes: z.string().max(1000).optional(),
    }),
  ),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const before = await get<any>("SELECT * FROM deals WHERE id = ?", id);
    if (!before) throw new HttpError(404, "Deal not found");
    const b = req.body;
    await tx(async () => {
      await run(
        `UPDATE deals SET stage=COALESCE(?,stage), agreed_price=COALESCE(?,agreed_price), agreement_date=COALESCE(?,agreement_date),
           registration_date=COALESCE(?,registration_date),
           title_transfer_due=CASE WHEN ?::date IS NOT NULL THEN (?::date + ?::int) ELSE title_transfer_due END, notes=COALESCE(?,notes), updated_at=now() WHERE id=?`,
        b.stage ?? null, b.agreedPrice ?? null, b.agreementDate ?? null, b.registrationDate ?? null,
        b.registrationDate ?? null, b.registrationDate ?? null, TITLE_TRANSFER_DAYS, b.notes ?? null, id,
      );
      // TX-5: when the deal is done, ownership moves to the buyer and history is preserved (PR-3)
      if (b.stage === "done" && before.stage !== "done") {
        await run("UPDATE ownership_records SET to_date = CURRENT_DATE WHERE property_id = ? AND to_date IS NULL AND relationship IN ('owner','seller')", before.property_id);
        await run("INSERT INTO ownership_records (property_id, customer_id, relationship, note) VALUES (?,?, 'owner', 'Title transferred via deal #' || ?)", before.property_id, before.buyer_customer_id, id);
        await run("UPDATE ownership_records SET to_date = CURRENT_DATE WHERE property_id = ? AND customer_id = ? AND relationship = 'prospective_buyer'", before.property_id, before.buyer_customer_id);
        await run("UPDATE properties SET status = 'sold', updated_at = now() WHERE id = ?", before.property_id);
      }
    });
    await audit({ req, action: "deal.update", entity: "deal", entityId: id, before: { stage: before.stage }, after: b });
    res.json({ ok: true });
  }),
);

/** TX-2: record a token payment (collected offline). Staff then decide to unlock documents. */
dealsRouter.post(
  "/:id/tokens",
  staff,
  validate(z.object({ amount: z.number().int().positive(), mode: z.string().max(30).optional(), reference: z.string().max(60).optional(), note: z.string().max(300).optional() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (!await get("SELECT 1 FROM deals WHERE id = ?", id)) throw new HttpError(404, "Deal not found");
    await run("INSERT INTO token_payments (deal_id, amount, mode, reference, note) VALUES (?,?,?,?,?)", id, req.body.amount, req.body.mode ?? null, req.body.reference ?? null, req.body.note ?? null);
    await run("UPDATE deals SET stage = CASE WHEN stage = 'interest' THEN 'token_advance' ELSE stage END, updated_at = now() WHERE id = ?", id);
    await audit({ req, action: "token.record", entity: "deal", entityId: id, after: { amount: req.body.amount } });
    res.status(201).json({ ok: true });
  }),
);

/** TX-2: buyer declines, so refund most of the token and retain a small percentage (rule is configurable). */
dealsRouter.post(
  "/:id/tokens/:tokenId/refund",
  staff,
  validate(z.object({ waiveRetention: z.boolean().default(false) })),
  wrap(async (req, res) => {
    const tokenId = Number(req.params.tokenId);
    const t = await get<any>("SELECT * FROM token_payments WHERE id = ? AND deal_id = ?", tokenId, Number(req.params.id));
    if (!t) throw new HttpError(404, "Token record not found");
    if (t.status !== "received") throw new HttpError(409, "This token has already been settled");
    const waive = req.body.waiveRetention;
    if (waive && !["management", "admin"].includes(req.user!.role)) throw new HttpError(403, "Only management can waive the retention (MG-4)");
    const retained = waive ? 0 : Math.round((t.amount * env.tokenRetentionPercent) / 100);
    await run(
      "UPDATE token_payments SET status = ?, refund_amount = ?, retained_amount = ?, waived_by = ? WHERE id = ?",
      retained === 0 ? "refunded" : "partially_refunded", t.amount - retained, retained, waive ? req.user!.id : null, tokenId,
    );
    await run("UPDATE deals SET documents_unlocked = 0, stage = 'cancelled', updated_at = now() WHERE id = ?", Number(req.params.id));
    await audit({ req, action: "token.refund", entity: "deal", entityId: Number(req.params.id), after: { retained, waive } });
    res.json({ refunded: t.amount - retained, retained });
  }),
);

/** MG-4 / TX-3: management waives the token for a specific buyer and unlocks documents. */
dealsRouter.post(
  "/:id/waive-token",
  requireRole("management", "admin"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    await run("INSERT INTO token_payments (deal_id, amount, status, waived_by, note) VALUES (?,0,'waived',?, 'Token waived by management')", id, req.user!.id);
    await run("UPDATE deals SET documents_unlocked = 1, stage = CASE WHEN stage = 'interest' THEN 'token_advance' ELSE stage END, updated_at = now() WHERE id = ?", id);
    await audit({ req, action: "token.waive", entity: "deal", entityId: id });
    res.json({ ok: true });
  }),
);

/** DL-4 (P1 staff switch): unlock or lock the property documents for this buyer. */
dealsRouter.post(
  "/:id/documents-access",
  staff,
  validate(z.object({ unlocked: z.boolean() })),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const hasToken = await get("SELECT 1 FROM token_payments WHERE deal_id = ? AND status IN ('received','waived')", id);
    if (req.body.unlocked && !hasToken) throw new HttpError(409, "Record the token advance (or waive it) before unlocking documents");
    const buyer = await get<{ vi: number; vs: number; vf: number }>(
      "SELECT c.vetting_identity AS vi, c.vetting_seriousness AS vs, c.vetting_financial AS vf FROM deals d JOIN customers c ON c.id = d.buyer_customer_id WHERE d.id = ?", id,
    );
    if (req.body.unlocked && buyer && !(buyer.vi && buyer.vs && buyer.vf) && req.user!.role === "crm") {
      throw new HttpError(409, "Complete the buyer vetting checklist (identity, seriousness, financial ability) first");
    }
    await run("UPDATE deals SET documents_unlocked = ?, updated_at = now() WHERE id = ?", Number(req.body.unlocked), id);
    await audit({ req, action: req.body.unlocked ? "documents.unlock" : "documents.lock", entity: "deal", entityId: id });
    res.json({ ok: true });
  }),
);
