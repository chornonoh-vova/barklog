import { getLogger } from "@logtape/logtape";
import { configureLogging } from "@repo/logging";
import cron from "node-cron";

import { createPushClient } from "./alerts/expo.js";
import { runAlerts } from "./alerts/run.js";
import { createContext } from "./context.js";
import { parseEnv } from "./env.js";
import { createJobs } from "./jobs.js";
import { syncAll } from "./sync.js";

const env = parseEnv(process.env);

await configureLogging({ service: "worker", level: env.LOG_LEVEL });
const log = getLogger(["worker"]);

const { deps, close } = createContext(env);
const jobs = createJobs();

// Under the `stop_grace_period` in compose.yaml, to leave time to close connections.
const SHUTDOWN_GRACE_MS = 25_000;

const tasks = [
  cron.schedule(
    env.SYNC_CRON,
    () =>
      jobs.run(async (signal) => {
        await syncAll(deps, { signal });
      }),
    { timezone: env.SYNC_TZ },
  ),
];

log.info("Scheduled {cron} ({timezone}).", { cron: env.SYNC_CRON, timezone: env.SYNC_TZ });

if (env.alerts === null) {
  log.info("Release alerts are off.");
} else {
  const { cron: schedule, accessToken } = env.alerts;
  const push = createPushClient(accessToken);

  tasks.push(
    cron.schedule(schedule, () =>
      jobs.run(async (signal) => {
        await runAlerts({ db: deps.db, pool: deps.pool, push, now: () => new Date(), signal });
      }),
    ),
  );
  log.info("Scheduled release alerts {cron}.", { cron: schedule });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    log.info("{signal} — shutting down.", { signal });
    await Promise.all(tasks.map((task) => task.stop()));
    if (!(await jobs.stop(SHUTDOWN_GRACE_MS))) {
      log.warning("A job is still running after {ms} ms; exiting without it.", {
        ms: SHUTDOWN_GRACE_MS,
      });
      process.exit(1);
    }
    await close();
    process.exit(0);
  });
}
