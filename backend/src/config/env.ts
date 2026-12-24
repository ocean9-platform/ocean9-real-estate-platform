import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// backend root = two levels up from src/config (works for both src/ and dist/)
const backendRoot = path.resolve(here, "..", "..");

const resolveFromRoot = (p: string) => (path.isAbsolute(p) ? p : path.resolve(backendRoot, p));

const nodeEnv = process.env.NODE_ENV ?? "development";
const isProd = nodeEnv === "production";

const jwtSecret = process.env.JWT_SECRET ?? "dev-only-secret-change-me";
if (isProd && (jwtSecret.startsWith("dev-only") || jwtSecret.startsWith("change-me") || jwtSecret.length < 32)) {
  throw new Error("JWT_SECRET must be set to a random string of at least 32 characters in production");
}

const otpDevMode = (process.env.OTP_DEV_MODE ?? "true") === "true";
if (isProd && otpDevMode) {
  throw new Error("OTP_DEV_MODE must be false in production (OTP would be exposed in API responses)");
}

export const env = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT ?? 4000),
  backendRoot,
  databaseUrl: process.env.DATABASE_URL ?? "postgres://ocean9:ocean9@localhost:5432/ocean9",
  databaseSsl: (process.env.DATABASE_SSL ?? "false") === "true",
  dbPoolMax: Number(process.env.DB_POOL_MAX ?? 10),
  uploadDir: resolveFromRoot(process.env.UPLOAD_DIR ?? "./uploads"),
  frontendDist: path.resolve(backendRoot, "..", "frontend", "dist"),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5173").split(",").map((s) => s.trim()),
  otpDevMode,
  sms: {
    provider: process.env.SMS_PROVIDER ?? "msg91",
    apiKey: process.env.SMS_API_KEY ?? "",
    senderId: process.env.SMS_SENDER_ID ?? "OCEAN9",
    templateId: process.env.SMS_TEMPLATE_ID ?? "",
  },
  tokenRetentionPercent: Number(process.env.TOKEN_RETENTION_PERCENT ?? 5),
  defaultCity: process.env.DEFAULT_CITY ?? "Mysore",
} as const;
