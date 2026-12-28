import type { PlanData } from "../types";
import { LOCAL_STORAGE_KEY, parsePlanImport } from "./local";
import { isOwnPlan } from "./visit";

/**
 * Plans on this device that wait for a decision. Nothing here is ever removed without the person's word,
 * unless the same plan is in their account.
 *
 * - The plan of someone without an account, from before those ended with the tab.
 * - A change that was under way when a sign-in ran out.
 */
export const KEPT_KEY = "plotmywealth_kept";
/** The plan from before has its own place, and stays there as it was. */
export const EARLIER_ID = "earlier";

export interface KeptPlan { id: string; plan: PlanData }

type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function deviceBox(): Box | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readList(box: Box | null): KeptPlan[] {
  try {
    const list = JSON.parse(box?.getItem(KEPT_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((item): item is KeptPlan => typeof item?.id === "string" && parsePlanImport(JSON.stringify(item.plan)).ok) : [];
  } catch {
    return [];
  }
}

export function listKept(box: Box | null = deviceBox()): KeptPlan[] {
  let earlier: PlanData | null = null;
  try {
    const raw = box?.getItem(LOCAL_STORAGE_KEY);
    const parsed = raw ? parsePlanImport(raw) : null;
    if (parsed?.ok && isOwnPlan(parsed.plan)) earlier = parsed.plan;
  } catch {
    // Storage is blocked, so nothing was kept
  }
  return [...(earlier ? [{ id: EARLIER_ID, plan: earlier }] : []), ...readList(box)];
}

function write(box: Box | null, key: string, value: unknown): boolean {
  try {
    box?.setItem(key, JSON.stringify(value));
    return box !== null;
  } catch {
    return false;
  }
}

/** Keeps a plan until the person decides. Returns its id, or null when this browser has no room for it. */
export function keepPlan(plan: PlanData, box: Box | null = deviceBox(), id = `kept-${Date.now()}`): string | null {
  return write(box, KEPT_KEY, [...readList(box).filter((item) => item.id !== id), { id, plan }]) ? id : null;
}

export function updateKept(id: string, plan: PlanData, box: Box | null = deviceBox()): void {
  // Another tab may have moved it to an account or erased it by now.
  if (!listKept(box).some((item) => item.id === id)) return;
  if (id === EARLIER_ID) write(box, LOCAL_STORAGE_KEY, plan);
  else write(box, KEPT_KEY, readList(box).map((item) => (item.id === id ? { id, plan } : item)));
}

export function dropKept(id: string, box: Box | null = deviceBox()): void {
  try {
    if (id === EARLIER_ID) {
      box?.removeItem(LOCAL_STORAGE_KEY);
      return;
    }
    const rest = readList(box).filter((item) => item.id !== id);
    if (rest.length > 0) write(box, KEPT_KEY, rest);
    else box?.removeItem(KEPT_KEY);
  } catch {
    // Nothing to do in a browser that blocks storage
  }
}
