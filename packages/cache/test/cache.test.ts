import { connect, createServer, type AddressInfo, type Socket } from "node:net";

import { configure, reset } from "@logtape/logtape";
import { afterAll, describe, expect, inject, test, vi } from "vitest";

import { createCache } from "../src/client.js";

const cache = createCache(inject("valkeyUrl"));

afterAll(async () => {
  await cache.close();
});

test("values round-trip as JSON", async () => {
  await cache.set("games:1", { id: 1, name: "Hades" }, 60);

  expect(await cache.get<{ id: number; name: string }>("games:1")).toEqual({
    id: 1,
    name: "Hades",
  });
});

test("a missing key reads as null", async () => {
  expect(await cache.get("nope")).toBeNull();
});

test("a zero TTL does not write", async () => {
  await cache.set("zero", "x", 0);
  expect(await cache.get("zero")).toBeNull();
});

test("incr counts up from nothing, which is how search:ver works", async () => {
  expect(await cache.incr("search:ver")).toBe(1);
  expect(await cache.incr("search:ver")).toBe(2);
});

test("ping reports a healthy connection, which /readyz depends on", async () => {
  expect(await cache.ping()).toBe(true);
});

test("a dead Valkey fails open rather than throwing", async () => {
  const dead = createCache("redis://127.0.0.1:1");

  expect(await dead.get("anything")).toBeNull();
  await expect(dead.set("anything", "value", 60)).resolves.toBeUndefined();
  expect(await dead.incr("counter")).toBeNull();
  expect(await dead.ping()).toBe(false);

  await dead.close();
});

test("incrAndExpire counts and puts a TTL on the key in one round trip", async () => {
  expect(await cache.incrAndExpire("rl:search:user_1:9000", 120)).toBe(1);
  expect(await cache.incrAndExpire("rl:search:user_1:9000", 120)).toBe(2);

  const ttl = await cache.ttlSeconds("rl:search:user_1:9000");
  expect(ttl).toBeGreaterThan(0);
  expect(ttl).toBeLessThanOrEqual(120);
});

test("incrAndExpire fails open, so a Valkey outage cannot reject requests", async () => {
  const dead = createCache("redis://127.0.0.1:1");
  expect(await dead.incrAndExpire("rl:search:user_1:9000", 120)).toBeNull();
  await dead.close();
});

describe("when the connection drops", () => {
  /** A proxy to the real Valkey that can go away and come back on the same port. */
  async function proxy() {
    const { hostname, port } = new URL(inject("valkeyUrl"));
    const sockets = new Set<Socket>();
    let up = true;

    const server = createServer((client) => {
      sockets.add(client.on("error", () => {}));
      if (!up) return void client.destroy();

      const upstream = connect(Number(port), hostname).on("error", () => {});
      sockets.add(upstream);
      client.pipe(upstream).pipe(client);
      client.on("close", () => upstream.destroy());
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    return {
      url: `redis://127.0.0.1:${(server.address() as AddressInfo).port}`,
      connections: () => sockets.size,
      down() {
        up = false;
        for (const socket of sockets) socket.destroy();
      },
      up() {
        up = true;
      },
      close: () => server.close(),
    };
  }

  test("commands fail open at once, and work again once Valkey is back", async () => {
    const valkey = await proxy();
    const dropped = createCache(valkey.url);
    expect(await dropped.incr("drop:count")).toBe(1);

    valkey.down();
    await vi.waitFor(async () => expect(await dropped.ping()).toBe(false));

    const startedAt = performance.now();
    expect(await dropped.incr("drop:count")).toBeNull();
    expect(await dropped.incrAndExpire("drop:limit", 60)).toBeNull();
    expect(performance.now() - startedAt).toBeLessThan(50);

    valkey.up();
    await vi.waitFor(async () => expect(await dropped.incr("drop:count")).toBe(2), 5_000);

    await dropped.close();
    valkey.close();
  });

  test("an outage is logged once, and so is its end", async () => {
    const messages: string[] = [];
    await configure({
      sinks: { out: ({ rawMessage }) => messages.push(String(rawMessage)) },
      loggers: [
        { category: ["cache"], sinks: ["out"] },
        { category: ["logtape", "meta"], sinks: [] },
      ],
    });
    const valkey = await proxy();
    const dropped = createCache(valkey.url);
    await dropped.ping();

    const before = valkey.connections();
    valkey.down();
    await vi.waitFor(() => expect(valkey.connections()).toBeGreaterThan(before + 2), 5_000);
    valkey.up();
    await vi.waitFor(async () => expect(await dropped.ping()).toBe(true), 5_000);

    expect(messages).toEqual(["Cache unavailable: {message}", "Cache is back."]);
    await dropped.close();
    valkey.close();
    await reset();
  });

  test("closing stops the reconnecting", async () => {
    const valkey = await proxy();
    const dropped = createCache(valkey.url);
    await dropped.ping();
    valkey.down();
    await vi.waitFor(async () => expect(await dropped.ping()).toBe(false));
    await dropped.close();

    const before = valkey.connections();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(valkey.connections()).toBe(before);
    valkey.close();
  });
});
