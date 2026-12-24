import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { insert, all, get, run } from "../db/connection.js";
import { signToken, requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate } from "../middleware/validate.js";
import { HttpError, wrap } from "../middleware/errorHandler.js";
import { normalizePhone, requestOtp, verifyOtp } from "../services/otp.js";
import { audit } from "../services/audit.js";
import { sendWelcomeEmail } from "../services/email.js";
import { env } from "../config/env.js";

export const authRouter = Router();

const phoneSchema = z.string().regex(/^(\+?91)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");
const signupRoles = ["buyer", "seller", "broker", "developer"] as const;

async function userPayload(id: number) {
  const u = (await get<any>("SELECT id, name, phone, email, role, tier, city_id AS cityId FROM users WHERE id = ?", id))!;
  return u;
}

async function ensureCustomer(userId: number, name: string, phone: string | null, cityId: number, email?: string | null): Promise<number> {
  const ex = await get<{ id: number; email: string | null }>("SELECT id, email FROM customers WHERE user_id = ? OR (phone IS NOT NULL AND phone = ?)", userId, phone);
  if (ex) {
    await run(
      "UPDATE customers SET user_id = COALESCE(user_id, ?), email = COALESCE(?, email) WHERE id = ?",
      userId,
      email ?? null,
      ex.id,
    );
    return ex.id;
  }
  return Number(await insert("INSERT INTO customers (user_id, city_id, name, phone, email) VALUES (?,?,?,?,?)", userId, cityId, name, phone, email ?? null));
}

export async function customerIdForUser(userId: number): Promise<number> {
  const u = (await get<any>("SELECT id, name, phone, email, city_id FROM users WHERE id = ?", userId))!;
  const city = u.city_id ?? (await get<{ id: number }>("SELECT id FROM cities WHERE name = ?", env.defaultCity))!.id;
  return await ensureCustomer(u.id, u.name, u.phone, city, u.email);
}

/** Step 1: send OTP (AC-1). Rate limited per IP and per phone. */
authRouter.post(
  "/otp/request",
  rateLimit({ windowMs: 15 * 60_000, max: 10, name: "otp" }),
  validate(z.object({ phone: phoneSchema })),
  wrap(async (req, res) => {
    const out = await requestOtp(req.body.phone);
    res.json({ sent: true, ...out });
  }),
);

/** Step 2: verify OTP. New phone numbers need name + role (signup). Optional email is tracked and saved. */
authRouter.post(
  "/otp/verify",
  rateLimit({ windowMs: 15 * 60_000, max: 20, name: "otp-verify" }),
  validate(
    z.object({
      phone: phoneSchema,
      code: z.string().length(6),
      name: z.string().trim().min(2).max(80).optional(),
      email: z.string().trim().email("Enter a valid email address").optional().or(z.literal("")),
      role: z.enum(signupRoles).optional(),
      consent: z.boolean().optional(),
    }),
  ),
  wrap(async (req, res) => {
    const { phone: raw, code, name, role, consent } = req.body;
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    const phone = normalizePhone(raw);
    if (!await verifyOtp(phone, code)) throw new HttpError(400, "Incorrect or expired code");

    let user = await get<any>("SELECT id, active, email FROM users WHERE phone = ?", phone);
    if (user && !user.active) throw new HttpError(403, "This account is disabled. Contact support.");
    if (!user) {
      if (!name) throw new HttpError(404, "No account found. Please sign up first.");
      if (!consent) throw new HttpError(400, "Please accept the Terms and Privacy Policy");
      const city = (await get<{ id: number }>("SELECT id FROM cities WHERE name = ?", env.defaultCity))!;
      const id = Number(
        await insert("INSERT INTO users (name, phone, email, role, city_id, consent_at) VALUES (?,?,?,?,?,now())", name, phone, email, role ?? "buyer", city.id),
      );
      await ensureCustomer(id, name, phone, city.id, email);
      user = { id };
      await audit({ userId: id, role: role ?? "buyer", action: "user.signup", entity: "user", entityId: id, after: { email: email ?? undefined } });
      if (email) {
        await sendWelcomeEmail(email, name);
      }
    } else if (email && !user.email) {
      // User provided email on subsequent login
      await run("UPDATE users SET email = ? WHERE id = ?", email, user.id);
      await run("UPDATE customers SET email = COALESCE(email, ?) WHERE user_id = ?", email, user.id);
      await sendWelcomeEmail(email, name ?? "there");
    }
    const u = await userPayload(user.id);
    res.json({ token: signToken(u.id, u.role), user: u });
  }),
);

/** Staff login (AC-2): email + password. A second factor is a planned addition (see docs/05-security.md). */
authRouter.post(
  "/login",
  rateLimit({ windowMs: 15 * 60_000, max: 10, name: "login" }),
  validate(z.object({ email: z.string().email(), password: z.string().min(1) })),
  wrap(async (req, res) => {
    const u = await get<any>("SELECT id, role, password_hash, active FROM users WHERE email = ?", req.body.email.toLowerCase());
    if (!u || !u.active || !u.password_hash || !bcrypt.compareSync(req.body.password, u.password_hash)) {
      throw new HttpError(401, "Incorrect email or password");
    }
    await audit({ userId: u.id, role: u.role, action: "user.login", entity: "user", entityId: u.id, req });
    res.json({ token: signToken(u.id, u.role), user: await userPayload(u.id) });
  }),
);

authRouter.get("/me", requireAuth, async (req, res) => {
  res.json({ user: await userPayload(req.user!.id) });
});

void all;
