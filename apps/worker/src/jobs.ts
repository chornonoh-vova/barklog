import { setTimeout } from "node:timers/promises";

/** Tracks running jobs so that shutting down can wait for them. */
export function createJobs() {
  const stopping = new AbortController();
  const running = new Set<Promise<unknown>>();

  return {
    async run(job: (signal: AbortSignal) => Promise<unknown>): Promise<void> {
      if (stopping.signal.aborted) return;

      const current = job(stopping.signal).finally(() => running.delete(current));
      running.add(current);
      await current;
    },

    /** Asks running jobs to stop; false if they are still running after `graceMs`. */
    async stop(graceMs: number): Promise<boolean> {
      stopping.abort(new Error("The worker is shutting down"));

      return Promise.race([
        Promise.allSettled(running).then(() => true),
        setTimeout(graceMs, false, { ref: false }),
      ]);
    },
  };
}
