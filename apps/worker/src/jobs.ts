/** Tracks running jobs so that shutting down can wait for them. */
export function createJobs() {
  const stopping = new AbortController();
  const running = new Set<Promise<void>>();

  return {
    async run(job: (signal: AbortSignal) => Promise<void>): Promise<void> {
      if (stopping.signal.aborted) return;

      const current = job(stopping.signal);
      running.add(current);
      try {
        await current;
      } finally {
        running.delete(current);
      }
    },

    /** Asks running jobs to stop; false if they are still running after `graceMs`. */
    async stop(graceMs: number): Promise<boolean> {
      stopping.abort(new Error("The worker is shutting down"));

      let timer: NodeJS.Timeout | undefined;
      const expired = new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), graceMs);
      });
      const finished = Promise.allSettled(running).then(() => true);
      try {
        return await Promise.race([finished, expired]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
