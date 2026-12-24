import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { get, run } from "../db/connection.js";
import { sendSms } from "./sms.js";

const OTP_TTL_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 5;

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** AC-1: creates a 6-digit OTP, stores only its hash, sends it by SMS. */
export async function requestOtp(phoneRaw: string): Promise<{ devCode?: string }> {
  const phone = normalizePhone(phoneRaw);
  const sent = (await get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM otp_codes WHERE phone = ? AND created_at > now() - interval '1 hour'",
    phone,
  ))!;
  if (sent.n >= MAX_SENDS_PER_HOUR) {
    throw Object.assign(new Error("Too many OTP requests. Try again in an hour."), { status: 429 });
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await run(
    "INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES (?,?, now() + make_interval(mins => ?))",
    phone,
    bcrypt.hashSync(code, 8),
    OTP_TTL_MINUTES,
  );
  await sendSms(phone, `Your Ocean@9 verification code is ${code}. It is valid for ${OTP_TTL_MINUTES} minutes.`);
  return env.otpDevMode ? { devCode: code } : {};
}

/** Returns true when the OTP is valid. Wrong codes count as attempts. */
export async function verifyOtp(phoneRaw: string, code: string): Promise<boolean> {
  const phone = normalizePhone(phoneRaw);
  const row = await get<{ id: number; code_hash: string; attempts: number }>(
    `SELECT id, code_hash, attempts FROM otp_codes
      WHERE phone = ? AND used = 0 AND expires_at > now()
      ORDER BY id DESC LIMIT 1`,
    phone,
  );
  if (!row || row.attempts >= MAX_ATTEMPTS) return false;
  if (!bcrypt.compareSync(code, row.code_hash)) {
    await run("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?", row.id);
    return false;
  }
  await run("UPDATE otp_codes SET used = 1 WHERE id = ?", row.id);
  return true;
}
