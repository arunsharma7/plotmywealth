import { useMemo } from "react";
import { factorsOf, type SimulationResult } from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { PlanData } from "../../types";
import { rankFactors, type RankedFactor } from "./stress";

/** Runs the test once for each nudge. */
export function useRankedFactors(plan: PlanData, simulation: SimulationResult, base: number | null, active: boolean): { ranked: RankedFactor[]; isRunning: boolean; error: string | null } {
  const factors = useMemo(() => (active ? factorsOf(plan) : []), [active, plan]);
  const plans = useMemo(() => factors.flatMap((item) => [item.worse.plan, ...(item.better ? [item.better.plan] : [])]), [factors]);
  const { results, isRunning, error } = useSimulations(plans, { base: simulation });
  const ranked = base !== null && results.length === plans.length && results.length > 0 ? rankFactors(factors, results, base) : [];
  return { ranked, isRunning, error };
}
