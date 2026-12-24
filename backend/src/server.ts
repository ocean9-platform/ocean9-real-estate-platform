import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = await createApp();
const server = app.listen(env.port, () => {
  console.log(`Ocean@9 API running on http://localhost:${env.port} (${env.nodeEnv})`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
