import type pg from "pg";

/**
 * Runs `job` only if no other session holds `key`; never waits for it. Losing the
 * lock's connection frees the lock, so the signal then tells `job` to stop, as it
 * does when `stop` aborts.
 */
export async function withAdvisoryLock<T>(
  pool: pg.Pool,
  key: number,
  job: (signal: AbortSignal) => Promise<T>,
  stop?: AbortSignal,
): Promise<{ locked: false } | { locked: true; value: T }> {
  // The advisory lock is session-scoped, so it needs one dedicated connection.
  const connection = await pool.connect();
  const lost = new AbortController();
  const onError = ({ message }: Error) => lost.abort(new Error(`Lost the lock: ${message}`));
  connection.on("error", onError);
  const signal = stop ? AbortSignal.any([lost.signal, stop]) : lost.signal;
  let unlockError: Error | undefined;

  try {
    const result = await connection.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [key],
    );
    if (!result.rows[0]?.locked) return { locked: false };

    try {
      return { locked: true, value: await job(signal) };
    } finally {
      await connection.query("SELECT pg_advisory_unlock($1)", [key]).catch((error: Error) => {
        unlockError = error;
      });
    }
  } finally {
    connection.off("error", onError);
    // With an error the pool closes the connection, which also frees the lock.
    connection.release(unlockError);
  }
}
