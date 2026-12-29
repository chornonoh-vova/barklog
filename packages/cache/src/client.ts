import { getLogger } from "@logtape/logtape";
// Named import: iovalkey is CJS and its default export is not constructable here.
import { Valkey } from "iovalkey";

const log = getLogger(["cache"]);

const MAX_RECONNECT_DELAY_MS = 2_000;

export interface Cache {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  incr(key: string): Promise<number | null>;
  /** New count, or `null` when Valkey is unreachable. */
  incrAndExpire(key: string, ttlSeconds: number): Promise<number | null>;
  ttlSeconds(key: string): Promise<number | null>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export function createCache(url: string): Cache {
  const client = new Valkey(url, {
    // Fail what was queued or in flight as soon as a connection is lost.
    maxRetriesPerRequest: 0,
    connectTimeout: 1_000,
    retryStrategy: (attempt) => Math.min(attempt * 100, MAX_RECONNECT_DELAY_MS),
  });

  // Commands wait for the first connection only: later the client would hold them
  // for as long as an outage lasts.
  let dropped = false;
  client.once("close", () => {
    dropped = true;
  });

  // Required: without a listener the client throws on unhandled 'error' events.
  // Every failed reconnect emits one, so only the first of an outage is logged.
  let down = false;
  client.on("error", (error: Error) => {
    if (!down) log.warning("Cache unavailable: {message}", { message: error.message });
    down = true;
  });
  client.on("ready", () => {
    if (down) log.info("Cache is back.");
    down = false;
  });

  async function failOpen<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
    if (dropped && client.status !== "ready") return fallback;

    try {
      return await operation();
    } catch (error) {
      log.warning("degraded: {message}", { message: (error as Error).message });
      return fallback;
    }
  }

  return {
    get: <T>(key: string) =>
      failOpen<T | null>(async () => {
        const raw = await client.get(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      }, null),

    set: (key, value, ttlSeconds) =>
      failOpen(async () => {
        if (ttlSeconds <= 0) return;
        await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
      }, undefined),

    incr: (key) => failOpen<number | null>(() => client.incr(key), null),

    incrAndExpire: (key, ttlSeconds) =>
      failOpen<number | null>(async () => {
        const results = await client.multi().incr(key).expire(key, ttlSeconds).exec();
        const first = results?.[0];
        if (!first) return null;

        const [error, value] = first;
        if (error) throw error;

        return Number(value);
      }, null),

    ttlSeconds: (key) =>
      failOpen<number | null>(async () => {
        const ttl = await client.ttl(key);
        return ttl < 0 ? null : ttl;
      }, null),

    ping: () => failOpen(async () => (await client.ping()) === "PONG", false),

    close: async () => {
      client.disconnect();
    },
  };
}
