import { parsePlanImport } from "../storage";
import type { PlanData } from "../types";

/**
 * A change that is still on its way to the server when the page closes. It is kept in this tab only,
 * so a reload can pick it up, and it goes away with the tab.
 */
const KEY = "plotmywealth_unsaved";

function box(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function holdUnsaved(planId: string, plan: PlanData): void {
  try {
    box()?.setItem(KEY, JSON.stringify({ planId, plan }));
  } catch {
    // No room, or storage is blocked. The save that is under way is all there is then.
  }
}

/** Reads the held change and forgets it. */
export function takeUnsaved(): { planId: string; plan: PlanData } | null {
  const held = peekUnsaved();
  dropUnsaved();
  return held;
}

export function peekUnsaved(): { planId: string; plan: PlanData } | null {
  try {
    const raw = box()?.getItem(KEY);
    if (!raw) return null;
    const held = JSON.parse(raw) as { planId?: unknown; plan?: unknown };
    const parsed = parsePlanImport(JSON.stringify(held.plan));
    return typeof held.planId === "string" && parsed.ok ? { planId: held.planId, plan: parsed.plan } : null;
  } catch {
    return null;
  }
}

export function dropUnsaved(): void {
  try {
    box()?.removeItem(KEY);
  } catch {
    // Nothing is held in a browser that blocks storage
  }
}
