import { getDefaultPlan, isFirstExample } from "../engine/defaults";
import type { FirstAnswers } from "../engine/firstPlan";
import type { PlanData } from "../types";
import { parsePlanImport, samePlan } from "./local";

/**
 * What someone without an account is working on. It ends with the browser tab.
 *
 * An app on a phone's home screen has no tab, and the phone may end it at any moment while another app is
 * open. There it is kept for a short while after someone leaves.
 */
export const VISIT_KEY = "plotmywealth_visit";
export const AWAY_LIMIT_MS = 30 * 60_000;

export interface Visit {
  plan: PlanData | null;
  /** The open plan is this kept one, and its changes go there. */
  keptId: string | null;
  /** The five sentences, half filled in. */
  answers: FirstAnswers | null;
}

export type FoundVisit =
  | { state: "none" }
  | { state: "open"; visit: Visit }
  /** The browser brought back a tab that was closed or asleep. Someone else may be looking now. */
  | { state: "away"; visit: Visit; at: number };

type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;
interface Boxes { tab: Box | null; device: Box | null; app: boolean }

/** Set when everything is erased and the page is about to load again, so nothing is written on the way out. */
let ended = false;

export function isHomeScreenApp(): boolean {
  if (typeof window === "undefined") return false;
  return (window.navigator as { standalone?: boolean } | undefined)?.standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

function storageOf(name: "sessionStorage" | "localStorage"): Storage | null {
  try {
    return typeof window === "undefined" ? null : window[name];
  } catch {
    return null;
  }
}

export function browserBoxes(): Boxes {
  return { tab: storageOf("sessionStorage"), device: storageOf("localStorage"), app: isHomeScreenApp() };
}

interface Stored extends Visit { at: number }

function parse(box: Box | null): Stored | null {
  try {
    const raw = box?.getItem(VISIT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Record<keyof Stored, unknown>>;
    const plan = value.plan ? parsePlanImport(JSON.stringify(value.plan)) : null;
    return {
      at: typeof value.at === "number" ? value.at : 0,
      plan: plan?.ok ? plan.plan : null,
      keptId: typeof value.keptId === "string" ? value.keptId : null,
      answers: value.answers && typeof value.answers === "object" ? value.answers as FirstAnswers : null,
    };
  } catch {
    return null;
  }
}

function remove(box: Box | null): void {
  try {
    box?.removeItem(VISIT_KEY);
  } catch {
    // Nothing is kept in a browser that blocks storage
  }
}

/** A clock that was set back counts as away too. */
const isAway = (at: number, now: number) => now - at > AWAY_LIMIT_MS || at - now > 60_000;

/** An example that nobody changed isn't anybody's plan, even if it was stored. With one change it is. */
export const isOwnPlan = (plan: PlanData): boolean => !samePlan(plan, getDefaultPlan()) && !isFirstExample(plan);

export function findVisit(boxes: Boxes = browserBoxes(), now = Date.now()): FoundVisit {
  const inApp = parse(boxes.device);
  // An app that isn't opened again can't clean up. A tab of the same browser does it then.
  if (inApp && isAway(inApp.at, now)) remove(boxes.device);
  const stored = boxes.app ? (inApp && !isAway(inApp.at, now) ? inApp : null) : parse(boxes.tab);
  if (!stored) return { state: "none" };

  const { at, ...visit } = stored;
  if (visit.plan && !isOwnPlan(visit.plan)) visit.plan = null;
  if (!visit.plan && !visit.keptId && !visit.answers) return { state: "none" };
  if (!isAway(at, now)) return { state: "open", visit };
  if (visit.plan || visit.keptId) return { state: "away", visit, at };
  remove(boxes.tab);
  return { state: "none" };
}

export function saveVisit(change: Partial<Visit>, boxes: Boxes = browserBoxes(), now = Date.now()): void {
  if (ended) return;
  const box = boxes.app ? boxes.device : boxes.tab;
  const { plan = null, keptId = null, answers = null } = parse(box) ?? {};
  try {
    box?.setItem(VISIT_KEY, JSON.stringify({ plan, keptId, answers, ...change, at: now }));
  } catch {
    // No room, or storage is blocked. The plan is still open on this page.
  }
}

/** Marks that someone is here now. */
export function touchVisit(boxes: Boxes = browserBoxes(), now = Date.now()): void {
  if (parse(boxes.app ? boxes.device : boxes.tab)) saveVisit({}, boxes, now);
}

/** True in a home screen app that was left for longer than a visit lasts. */
export function hasVisitExpired(boxes: Boxes = browserBoxes(), now = Date.now()): boolean {
  const stored = boxes.app ? parse(boxes.device) : null;
  return stored !== null && isAway(stored.at, now);
}

export function clearVisit(boxes: Boxes = browserBoxes()): void {
  remove(boxes.app ? boxes.device : boxes.tab);
}

/** Erases what is open and loads the page again, so that nothing of it is left in memory either. */
export function endVisit(): void {
  clearVisit();
  ended = true;
  window.location.hash = "";
  window.location.reload();
}
