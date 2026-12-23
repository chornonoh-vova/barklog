import type pg from "pg";

/** Runs `job` only if no other session holds `key`; never waits for it. */
export async function withAdvisoryLock<T>(
  pool: pg.Pool,
  key: number,
  job: () => Promise<T>,
): Promise<{ locked: false } | { locked: true; value: T }> {
  // The advisory lock is session-scoped, so it needs one dedicated connection.
  const connection = await pool.connect();

  try {
    const result = await connection.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [key],
    );
    if (!result.rows[0]?.locked) return { locked: false };

    try {
      return { locked: true, value: await job() };
    } finally {
      await connection.query("SELECT pg_advisory_unlock($1)", [key]);
    }
  } finally {
    connection.release();
  }
}
