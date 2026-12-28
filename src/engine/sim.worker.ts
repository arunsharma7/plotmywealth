import type { PlanData } from "../types";
import { runHistoricalSimulation } from "./historical";
import { runMonteCarloSimulation } from "./monteCarlo";
import type { SimulationResult } from "./percentiles";

export type SimulationKind = "monteCarlo" | "historical";

export interface SimulationWorkerRequest {
  id: number;
  kind: SimulationKind;
  /** Every plan is run against the same markets. */
  plans: readonly PlanData[];
  runs?: number;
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
  const { id, kind, plans, runs } = event.data;

  try {
    const results = plans.map((plan) =>
      kind === "monteCarlo" ? runMonteCarloSimulation(plan, runs) : runHistoricalSimulation(plan));
    scope.postMessage({ id, results });
  } catch (error) {
    scope.postMessage({ id, results: [], error: error instanceof Error ? error.message : String(error) });
  }
};
