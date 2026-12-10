import { initDb } from "@workspace/db";
import app from "./app";
import { env, liveConfigured, mailConfigured, recordingConfigured } from "./lib/env";
import { logger } from "./lib/logger";
import { startScheduler } from "./lib/scheduler";
import { loadCatalog } from "./lib/catalog";

const database = await initDb({ migrationsFolder: env.migrationsFolder, pgliteDir: env.pgliteDir });
await loadCatalog().catch((err) => logger.warn({ err }, "Could not load catalog on startup"));

const server = app.listen(env.port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info(
    {
      port: env.port,
      database,
      payments: env.payment.provider,
      live: liveConfigured,
      recording: recordingConfigured,
      mail: mailConfigured ? "smtp" : "outbox",
    },
    "Server listening",
  );
  startScheduler();
});

// Docker stops containers with SIGTERM: finish requests in flight before exiting.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    logger.info({ signal }, "Shutting down");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
