import type { PlanData } from "../types";
import { runHistoricalSimulation } from "./historical";
import { MARKET_YEARS } from "./marketHistory";
import { DEFAULT_RUNS, runMonteCarloSimulation } from "./monteCarlo";
import type { SimulationResult } from "./percentiles";
import { FULL_RUNS, runRealMarketSimulation, startRealMarkets } from "./realMarkets";

export type SimulationKind = "monteCarlo" | "historical";

export interface SimulationWorkerRequest {
  id: number;
  kind: SimulationKind;
  /** Every plan is run against the same markets. */
  plans: readonly PlanData[];
  /** Real years since 1900, for the futures and for the replay of history. Otherwise random years, and history since 1928. */
  realMarkets?: boolean;
  /** Goes on to `FULL_RUNS` after the first answer. Only for one plan, and for real markets. */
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
  const { id, kind, plans, realMarkets = false, full = false } = event.data;

  try {
    if (kind === "monteCarlo" && realMarkets && full && plans.length === 1) {
      const futures = startRealMarkets(plans[0]);
      futures.add(DEFAULT_RUNS);
      scope.postMessage({ id, results: [futures.result()], more: true });
      futures.add(FULL_RUNS - DEFAULT_RUNS);
      scope.postMessage({ id, results: [futures.result()] });
      return;
    }
    const results = plans.map((plan) => {
      if (kind === "historical") return runHistoricalSimulation(plan, realMarkets ? MARKET_YEARS : undefined);
      return realMarkets ? runRealMarketSimulation(plan) : runMonteCarloSimulation(plan);
    });
    scope.postMessage({ id, results });
  } catch (error) {
    scope.postMessage({ id, results: [], error: error instanceof Error ? error.message : String(error) });
  }
};
