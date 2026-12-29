import { sql } from "drizzle-orm";
import { afterAll, expect, inject, test, vi } from "vitest";

import { createDb } from "../src/client.js";

const { db, pool, close } = createDb(inject("databaseUrl"));
const admin = createDb(inject("databaseUrl"));

afterAll(async () => {
  await close();
  await admin.close();
});

const backendPid = async (client: { query: typeof pool.query }) =>
  (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;

const kill = (pid: number) => admin.db.execute(sql`SELECT pg_terminate_backend(${pid})`);

// Vitest fails the run on an uncaught error, which is what a missing listener causes.
test("losing an idle connection leaves the pool working", async () => {
  await kill(await backendPid(pool));
  await vi.waitFor(() => expect(pool.totalCount).toBe(0));

  await expect(db.execute(sql`SELECT 1`)).resolves.toBeDefined();
});

test("losing a connection in use leaves the pool working", async () => {
  const connection = await pool.connect();
  const lost = new Promise((resolve) => connection.once("end", resolve));
  await kill(await backendPid(connection as unknown as { query: typeof pool.query }));
  await lost;
  connection.release();

  await expect(db.execute(sql`SELECT 1`)).resolves.toBeDefined();
});

test("losing the connection of a transaction rejects only that transaction", async () => {
  const transaction = db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
    await kill(rows[0]!.pid);
    await tx.execute(sql`SELECT 1`);
  });

  await expect(transaction).rejects.toThrow();
  await expect(db.execute(sql`SELECT 1`)).resolves.toBeDefined();
});
