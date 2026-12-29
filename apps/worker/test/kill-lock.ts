import type { Database } from "@repo/db";

/** Ends the Postgres session that holds the advisory lock, as a dropped connection does. */
export async function killLockHolder(pool: Database["pool"], key: number): Promise<void> {
  const { rowCount } = await pool.query(
    `SELECT pg_terminate_backend(pid) FROM pg_locks
     WHERE locktype = 'advisory' AND granted AND objid = $1`,
    [key],
  );
  if (rowCount !== 1) throw new Error(`Expected one session to hold lock ${key}, got ${rowCount}`);
}
