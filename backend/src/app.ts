import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "node:fs";
import path from "node:path";
import { env } from "./config/env.js";
import { migrate } from "./db/migrate.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { requireAuth } from "./middleware/auth.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { publicRouter } from "./routes/public.js";
import { accountRouter } from "./routes/account.js";
import { leadsRouter } from "./routes/console/leads.js";
import { customersRouter } from "./routes/console/customers.js";
import { propertiesRouter } from "./routes/console/properties.js";
import { tasksRouter } from "./routes/console/tasks.js";
import { dealsRouter } from "./routes/console/deals.js";
import { dashboardRouter } from "./routes/console/dashboard.js";
import { adminRouter } from "./routes/console/admin.js";

/**
 * Request pipeline (see docs/04-middleware.md):
 *  helmet -> cors -> json parser -> requestLogger -> rateLimit -> [routes: auth -> role -> validate -> handler] -> notFound -> errorHandler
 */
export async function createApp() {
  await migrate();
  const app = express();
  app.set("trust proxy", 1); // behind nginx / a load balancer
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" }, contentSecurityPolicy: false }));
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(requestLogger);
  app.use("/api", rateLimit({ windowMs: 60_000, max: 300, name: "api" }));

  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  // Public photos and videos (documents are NOT served from here: they live in uploads/private)
  app.use("/uploads", express.static(path.join(env.uploadDir, "public"), { maxAge: "7d", fallthrough: false }));

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);
  app.use("/api/account", accountRouter);
  app.use("/api/console/leads", requireAuth, leadsRouter);
  app.use("/api/console/customers", requireAuth, customersRouter);
  app.use("/api/console/properties", requireAuth, propertiesRouter);
  app.use("/api/console/tasks", requireAuth, tasksRouter);
  app.use("/api/console/deals", requireAuth, dealsRouter);
  app.use("/api/console/dashboard", requireAuth, dashboardRouter);
  app.use("/api/console/admin", requireAuth, adminRouter);
  app.use("/api", notFound);

  // Single-server deployment: serve the built website from the same process
  const index = path.join(env.frontendDist, "index.html");
  if (fs.existsSync(index)) {
    app.use(express.static(env.frontendDist, { maxAge: "1h", index: false }));
    app.get("*", (_req, res) => res.sendFile(index));
  }

  app.use(errorHandler);
  return app;
}
