import { HAS_ACCOUNTS } from "../edition";
import { KEPT_KEY, keepPlan, type KeptPlan } from "./kept";
import { LOCAL_STORAGE_KEY, parsePlanImport } from "./local";

/** The app had another name before. Its plans and settings in this browser still stand under that one. */
export const EARLIER_PREFIX = "wealthprojection_";
const PREFIX = "plotmywealth_";

type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const ON_DEVICE = ["kept", "plan", "visit", "autosave", "theme", "appearance"];
const IN_TAB = ["visit", "unsaved"];

function readKept(raw: string): KeptPlan[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list as KeptPlan[] : [];
  } catch {
    return [];
  }
}

/** Both names hold something, which takes a tab that still ran the earlier version. Returns whether the old one can go. */
function join(box: Box, key: string, old: string, current: string): boolean {
  if (key === KEPT_KEY) {
    const list = readKept(current);
    box.setItem(key, JSON.stringify([...list, ...readKept(old).filter((item) => !list.some(({ id }) => id === item.id))]));
  } else if (key === LOCAL_STORAGE_KEY && old !== current) {
    const parsed = parsePlanImport(old);
    return parsed.ok && keepPlan(parsed.plan, box) !== null;
  }
  return true;
}

/** What was moved is removed under the old name only after it stands under the new one. */
export function moveEarlierNames(box: Box, names: string[]): void {
  for (const name of names) {
    try {
      const old = box.getItem(EARLIER_PREFIX + name);
      if (old === null) continue;
      const key = PREFIX + name;
      const current = box.getItem(key);
      if (current === null) box.setItem(key, old);
      else if (!join(box, key, old, current)) continue;
      box.removeItem(EARLIER_PREFIX + name);
    } catch {
      // No room, or storage is blocked. It stays where it was, and the next start tries again.
    }
  }
}

// Runs before anything else reads the storage: main.tsx imports this first. The public site never had another name.
if (HAS_ACCOUNTS && typeof window !== "undefined") {
  try {
    moveEarlierNames(window.localStorage, ON_DEVICE);
    moveEarlierNames(window.sessionStorage, IN_TAB);
  } catch {
    // Storage is blocked, so there is nothing to move
  }
}
