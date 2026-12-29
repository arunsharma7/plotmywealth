import type { PlanData } from "../types";
import { runHistoricalSimulation } from "./historical";
import { MARKET_YEARS } from "./marketHistory";
import type { SimulationResult } from "./percentiles";
import { DEFAULT_RUNS, FULL_RUNS, runRealMarketSimulation, startRealMarkets } from "./realMarkets";

export type SimulationKind = "monteCarlo" | "historical";

export interface SimulationWorkerRequest {
  id: number;
  kind: SimulationKind;
  /** Every plan is run against the same futures. */
  plans: readonly PlanData[];
  /** Goes on to `FULL_RUNS` after the first answer. Only for one plan. */
  full?: boolean;
}

export interface SimulationWorkerResponse {
  id: number;
  results: SimulationResult[];
  /** True for a first answer that a fuller one follows. */
  more?: boolean;
  error?: string;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<SimulationWorkerRequest>) => void) | null;
  postMessage(message: SimulationWorkerResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<SimulationWorkerRequest>) => {
  const { id, kind, plans, full = false } = event.data;

  try {
    if (kind === "monteCarlo" && full && plans.length === 1) {
      const futures = startRealMarkets(plans[0]);
      futures.add(DEFAULT_RUNS);
      scope.postMessage({ id, results: [futures.result()], more: true });
      futures.add(FULL_RUNS - DEFAULT_RUNS);
      scope.postMessage({ id, results: [futures.result()] });
      return;
    }
    const results = plans.map((plan) => (
      kind === "historical" ? runHistoricalSimulation(plan, MARKET_YEARS) : runRealMarketSimulation(plan)
    ));
    scope.postMessage({ id, results });
  } catch (error) {
    scope.postMessage({ id, results: [], error: error instanceof Error ? error.message : String(error) });
  }
};
