/**
 * Scheduler — the real "wave engine".
 *
 * `runPool` is a sliding-window concurrency limiter: it keeps up to
 * `maxConcurrency` clones in flight and launches the next queued clone the
 * instant one finishes. This is strictly better than fixed waves, which idle
 * fast clones while waiting on the slowest in their batch.
 *
 * `runWaves` is the opt-in barrier mode for callers who genuinely need each
 * batch to fully complete before the next begins (e.g. wave N depends on a
 * merged view of wave N-1).
 */

import { defaults } from "../config/defaults.ts";
import type { CloneSpec } from "./clone.ts";
import { type CloneResult, failedResult } from "./result.ts";

export type RunFn<T> = (spec: CloneSpec, index: number) => Promise<CloneResult<T>>;

export interface PoolOptions {
  maxConcurrency?: number;
  onStart?: (spec: CloneSpec, index: number) => void;
  onResult?: (result: CloneResult, index: number) => void;
}

/** Sliding-window pool. Results are returned in input order. Never rejects. */
export function runPool<T = unknown>(
  specs: CloneSpec[],
  runFn: RunFn<T>,
  opts: PoolOptions = {},
): Promise<CloneResult<T>[]> {
  const cap = Math.max(1, opts.maxConcurrency ?? defaults.maxConcurrency);
  const results: CloneResult<T>[] = new Array(specs.length);
  if (specs.length === 0) return Promise.resolve(results);

  let next = 0;
  let active = 0;
  let completed = 0;

  return new Promise<CloneResult<T>[]>((resolve) => {
    const pump = () => {
      while (active < cap && next < specs.length) {
        const index = next++;
        const spec = specs[index];
        active++;
        opts.onStart?.(spec, index);

        // A runFn that throws must not kill the pool — wrap it as a failure.
        Promise.resolve()
          .then(() => runFn(spec, index))
          .then(
            (r) => r,
            (err) =>
              failedResult<T>(
                spec.key,
                spec.role,
                spec.model,
                "failed",
                `runner threw: ${err instanceof Error ? err.message : String(err)}`,
              ),
          )
          .then((r) => {
            results[index] = r;
            opts.onResult?.(r, index);
            active--;
            completed++;
            if (completed === specs.length) resolve(results);
            else pump();
          });
      }
    };
    pump();
  });
}

/** Barrier mode: run sequential waves of up to `maxConcurrency` clones each. */
export async function runWaves<T = unknown>(
  specs: CloneSpec[],
  runFn: RunFn<T>,
  opts: PoolOptions = {},
): Promise<CloneResult<T>[]> {
  const size = Math.max(1, opts.maxConcurrency ?? defaults.maxConcurrency);
  const out: CloneResult<T>[] = [];
  for (let i = 0; i < specs.length; i += size) {
    const wave = specs.slice(i, i + size);
    const waveResults = await runPool<T>(wave, (s, j) => runFn(s, i + j), opts);
    out.push(...waveResults);
  }
  return out;
}
