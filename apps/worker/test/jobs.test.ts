import { expect, test, vi } from "vitest";

import { createJobs } from "../src/jobs.js";

/** A job that finishes only when told to. */
function heldJob() {
  let finish!: () => void;
  const held = new Promise<void>((resolve) => (finish = resolve));
  const job = vi.fn((_signal: AbortSignal) => held);
  return { job, finish };
}

test("stopping asks the running job to stop and waits for it", async () => {
  const jobs = createJobs();
  const { job, finish } = heldJob();
  void jobs.run(job);
  const signal = job.mock.calls[0]![0];
  expect(signal.aborted).toBe(false);

  const stopped = vi.fn();
  const stopping = jobs.stop(5_000).then(stopped);
  expect(signal.aborted).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(stopped).not.toHaveBeenCalled();

  finish();
  await stopping;
  expect(stopped).toHaveBeenCalledWith(true);
});

test("stopping gives up on a job that outlasts the grace period", async () => {
  const jobs = createJobs();
  void jobs.run(heldJob().job);

  expect(await jobs.stop(20)).toBe(false);
});

test("no job starts once stopping", async () => {
  const jobs = createJobs();
  const job = vi.fn(async () => {});

  expect(await jobs.stop(5_000)).toBe(true);
  await jobs.run(job);

  expect(job).not.toHaveBeenCalled();
});

test("a failed job neither blocks nor fails stopping", async () => {
  const jobs = createJobs();
  const failing = jobs.run(async () => {
    throw new Error("job failed");
  });

  expect(await jobs.stop(5_000)).toBe(true);
  await expect(failing).rejects.toThrow("job failed");
});
