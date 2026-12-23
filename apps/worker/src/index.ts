import { getLogger } from "@logtape/logtape";
import { configureLogging } from "@repo/logging";
import cron from "node-cron";

import { createPushClient } from "./alerts/expo.js";
import { runAlerts } from "./alerts/run.js";
import { createContext } from "./context.js";
import { parseEnv } from "./env.js";
import { syncAll } from "./sync.js";

const env = parseEnv(process.env);

await configureLogging({ service: "worker", level: env.LOG_LEVEL });
const log = getLogger(["worker"]);

const { deps, close } = createContext(env);

const tasks = [
  cron.schedule(
    env.SYNC_CRON,
    async () => {
      await syncAll(deps);
    },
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
    cron.schedule(schedule, async () => {
      await runAlerts({ db: deps.db, pool: deps.pool, push, now: () => new Date() });
    }),
  );
  log.info("Scheduled release alerts {cron}.", { cron: schedule });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    log.info("{signal} — shutting down.", { signal });
    await Promise.all(tasks.map((task) => task.stop()));
    await close();
    process.exit(0);
  });
}
