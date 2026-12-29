import { createDb } from "@repo/db";
import { afterAll, expect, inject, test, vi } from "vitest";

import { withAdvisoryLock } from "../src/lock.js";
import { killLockHolder } from "./kill-lock.js";

const { pool, close } = createDb(inject("databaseUrl"));
const KEY = 42;

afterAll(async () => {
  await close();
});

test("runs the job, then frees the lock and the connection", async () => {
  expect(await withAdvisoryLock(pool, KEY, async () => "done")).toEqual({
    locked: true,
    value: "done",
  });

  expect(await withAdvisoryLock(pool, KEY, async () => "again")).toMatchObject({ locked: true });
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("does not run the job while another session holds the lock", async () => {
  const job = vi.fn();

  await withAdvisoryLock(pool, KEY, async () => {
    expect(await withAdvisoryLock(pool, KEY, job)).toEqual({ locked: false });
  });

  expect(job).not.toHaveBeenCalled();
});

test("frees the lock and the connection when the job fails", async () => {
  await expect(
    withAdvisoryLock(pool, KEY, async () => {
      throw new Error("job failed");
    }),
  ).rejects.toThrow("job failed");

  expect(await withAdvisoryLock(pool, KEY, async () => "next")).toMatchObject({ locked: true });
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("tells the job when the connection holding the lock is lost", async () => {
  const run = await withAdvisoryLock(pool, KEY, async (signal) => {
    expect(signal.aborted).toBe(false);
    await killLockHolder(pool, KEY);
    await vi.waitFor(() => expect(signal.aborted).toBe(true));
    return "stopped";
  });

  expect(run).toEqual({ locked: true, value: "stopped" });
  expect(await withAdvisoryLock(pool, KEY, async () => "next")).toMatchObject({ locked: true });
});

test("closes the connection when unlocking fails, so the lock cannot stay held", async () => {
  const connection = await pool.connect();
  const realQuery = connection.query.bind(connection);
  const query = vi
    .spyOn(connection, "query")
    .mockImplementationOnce(realQuery as never)
    .mockImplementationOnce((() => Promise.reject(new Error("unlock failed"))) as never);
  const release = vi.spyOn(connection, "release");
  const one = { connect: async () => connection } as unknown as typeof pool;

  expect(await withAdvisoryLock(one, KEY, async () => "done")).toMatchObject({ value: "done" });

  expect(release).toHaveBeenCalledWith(expect.objectContaining({ message: "unlock failed" }));
  query.mockRestore();
  expect(await withAdvisoryLock(pool, KEY, async () => "next")).toMatchObject({ locked: true });
});
