import type { PlanData } from "../types";
import { runHistoricalSimulation } from "./historical";
import { MARKET_YEARS } from "./marketHistory";
import { runMonteCarloSimulation } from "./monteCarlo";
import type { SimulationResult } from "./percentiles";
import { runRealMarketSimulation } from "./realMarkets";

export type SimulationKind = "monteCarlo" | "historical";

export interface SimulationWorkerRequest {
  id: number;
  kind: SimulationKind;
  /** Every plan is run against the same markets. */
  plans: readonly PlanData[];
  runs?: number;
  /** Real years since 1900, for the futures and for the replay of history. Otherwise random years, and history since 1928. */
  realMarkets?: boolean;
}

export interface SimulationWorkerResponse {
  id: number;
  results: SimulationResult[];
  error?: string;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<SimulationWorkerRequest>) => void) | null;
  postMessage(message: SimulationWorkerResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<SimulationWorkerRequest>) => {
  const { id, kind, plans, runs, realMarkets = false } = event.data;

  try {
    const results = plans.map((plan) => {
      if (kind === "historical") return runHistoricalSimulation(plan, realMarkets ? MARKET_YEARS : undefined);
      return realMarkets ? runRealMarketSimulation(plan, runs) : runMonteCarloSimulation(plan, runs);
    });
    scope.postMessage({ id, results });
  } catch (error) {
    scope.postMessage({ id, results: [], error: error instanceof Error ? error.message : String(error) });
  }
};
