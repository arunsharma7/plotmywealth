import { useEffect, useMemo, useRef, useState } from "react";
import { REAL_MARKETS } from "../edition";
import type { PlanData } from "../types";
import { simulationToday } from "./display";
import { EMPTY_RESULT, inStepWith, type SimulationResult } from "./percentiles";
import type { SimulationKind, SimulationWorkerRequest, SimulationWorkerResponse } from "./sim.worker";

export interface SimulationsState {
  /** One result for each plan, in today's dollars. Empty until the first run has finished. */
  results: SimulationResult[];
  /** True while newer results are on their way. The last ones stay in `results` until then. */
  isRunning: boolean;
  /** True while a first answer shows and more futures are still being added to it. */
  isFilling: boolean;
  error: string | null;
}

export interface SimulationOptions {
  kind?: SimulationKind;
  /** Shows a first answer early, and goes on to many more futures. Only for a single plan. */
  full?: boolean;
  /** The plan these are versions of, so that their answers stay in step with its own. */
  base?: SimulationResult;
}

interface Completed {
  plans: readonly PlanData[];
  kind: SimulationKind;
  full: boolean;
  more: boolean;
  results: SimulationResult[];
  error: string | null;
}

/** Waits for a pause in typing before it starts the next run. The first run starts at once. */
const START_DELAY_MS = 180;

/** Shares many plans out over a few workers, and leaves a processor for the page. */
export function splitWork(count: number, processors = 2): [from: number, to: number][] {
  const workers = Math.max(1, Math.min(4, processors - 1, Math.ceil(count / 2)));
  const size = Math.ceil(count / workers);
  return Array.from({ length: Math.ceil(count / size) }, (_, index) => [index * size, Math.min(count, (index + 1) * size)]);
}

/**
 * Runs plans in Web Workers, all against the same markets. Pass a memoized `plans` array.
 * A newer request ends the previous one, so quick edits never block the page.
 */
export function useSimulations(
  plans: readonly PlanData[],
  { kind = "monteCarlo", full = false, base }: SimulationOptions = {},
): SimulationsState {
  const [completed, setCompleted] = useState<Completed | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (plans.length === 0 || typeof Worker === "undefined") return;
    const workers: Worker[] = [];
    const stop = () => workers.forEach((worker) => worker.terminate());

    const finish = (results: SimulationResult[], error: string | null, more = false) => {
      if (!more) stop();
      setCompleted({ plans, kind, full, more, error, results: results.map((item, i) => simulationToday(item, plans[i].settings)) });
    };
    const timer = setTimeout(() => {
      const all: SimulationResult[] = [];
      const parts = splitWork(plans.length, navigator.hardwareConcurrency);
      let open = parts.length;
      for (const [from, to] of parts) {
        const worker = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
        workers.push(worker);
        worker.addEventListener("message", ({ data }: MessageEvent<SimulationWorkerResponse>) => {
          if (data.error) return finish([], data.error);
          if (data.more) return finish(data.results, null, true);
          data.results.forEach((result, index) => { all[from + index] = result; });
          open -= 1;
          if (open === 0) finish(all, null);
        });
        worker.addEventListener("error", (event: ErrorEvent) => finish([], event.message || "The simulation stopped"));
        const request: SimulationWorkerRequest = { id: 1, kind, plans: plans.slice(from, to), realMarkets: REAL_MARKETS, full };
        worker.postMessage(request);
      }
    }, started.current ? START_DELAY_MS : 0);
    started.current = true;

    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [plans, kind, full]);

  const isCurrent = completed !== null && completed.plans === plans && completed.kind === kind && completed.full === full;
  const usable = completed !== null && completed.kind === kind && completed.plans.length === plans.length;
  const found = usable ? completed.results : null;
  const results = useMemo(() => (found ?? []).map((result) => inStepWith(result, base)), [found, base]);
  return {
    results,
    isRunning: plans.length > 0 && !isCurrent,
    isFilling: isCurrent && completed.more,
    error: isCurrent ? completed.error : null,
  };
}

export function useSimulation(plan: PlanData, options?: SimulationOptions) {
  const [plans, setPlans] = useState<readonly PlanData[]>(() => [plan]);
  if (plans[0] !== plan) setPlans([plan]);
  const { results, isRunning, isFilling, error } = useSimulations(plans, options);
  return { result: results[0] ?? EMPTY_RESULT, isRunning, isFilling, error };
}
