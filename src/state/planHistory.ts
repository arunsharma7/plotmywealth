import type { PlanData } from "../types";

export type SyncStatus = "saved" | "unsaved" | "syncing" | "offline";

export interface PlanHistoryState {
  past: PlanData[];
  present: PlanData;
  future: PlanData[];
  maxDepth: number;
}

export const DEFAULT_MAX_HISTORY = 50;

export function createPlanHistory(
  initial: PlanData,
  maxDepth: number = DEFAULT_MAX_HISTORY,
): PlanHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
    maxDepth: Math.max(1, Math.floor(maxDepth)),
  };
}

export function pushPlanState(state: PlanHistoryState, next: PlanData): PlanHistoryState {
  if (next === state.present) return state;

  const nextPast = [...state.past, state.present];
  const trimmedPast = nextPast.length > state.maxDepth
    ? nextPast.slice(nextPast.length - state.maxDepth)
    : nextPast;

  return {
    past: trimmedPast,
    present: next,
    future: [],
    maxDepth: state.maxDepth,
  };
}

export function replacePlanState(state: PlanHistoryState, next: PlanData): PlanHistoryState {
  return {
    past: [],
    present: next,
    future: [],
    maxDepth: state.maxDepth,
  };
}

export function undoPlanState(state: PlanHistoryState): PlanHistoryState {
  if (state.past.length === 0) return state;

  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxDepth: state.maxDepth,
  };
}

export function redoPlanState(state: PlanHistoryState): PlanHistoryState {
  if (state.future.length === 0) return state;

  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxDepth: state.maxDepth,
  };
}

export function canUndo(state: PlanHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: PlanHistoryState): boolean {
  return state.future.length > 0;
}
