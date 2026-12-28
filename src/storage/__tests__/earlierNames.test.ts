import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine/defaults";
import type { PlanData } from "../../types";
import { EARLIER_PREFIX, moveEarlierNames } from "../earlierNames";
import { EARLIER_ID, listKept } from "../kept";
import { parsePlanImport, serializePlanExport } from "../local";

function boxOf(start: Record<string, string>, room = true) {
  const map = new Map(Object.entries(start));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { if (!room) throw new Error("full"); map.set(key, value); },
    removeItem: (key: string) => void map.delete(key),
  };
}

function planNamed(name: string): PlanData {
  const plan = getDefaultPlan();
  return { ...plan, settings: { ...plan.settings, name, currentAge: 41 } };
}
const NAMES = ["kept", "plan", "theme"];
const old = (name: string) => EARLIER_PREFIX + name;

describe("what the app stored under its earlier name", () => {
  it("moves over as it was, once", () => {
    const box = boxOf({
      [old("plan")]: JSON.stringify(planNamed("Mine")),
      [old("kept")]: JSON.stringify([{ id: "kept-1", plan: planNamed("Waiting") }]),
      [old("theme")]: "chalk",
      pocketbase_auth: "signed in",
    });
    moveEarlierNames(box, NAMES);
    expect([...box.map.keys()].sort()).toEqual(["plotmywealth_kept", "plotmywealth_plan", "plotmywealth_theme", "pocketbase_auth"]);
    expect(box.map.get("plotmywealth_theme")).toBe("chalk");
    expect(listKept(box).map(({ id, plan }) => [id, plan.settings.name])).toEqual([[EARLIER_ID, "Mine"], ["kept-1", "Waiting"]]);
    const after = new Map(box.map);
    moveEarlierNames(box, NAMES);
    expect(box.map).toEqual(after);
  });

  it("keeps both when each name holds a plan", () => {
    const box = boxOf({
      [old("plan")]: JSON.stringify(planNamed("Old")),
      [old("kept")]: JSON.stringify([{ id: "kept-1", plan: planNamed("Old kept") }]),
      [old("theme")]: "chalk",
      plotmywealth_plan: JSON.stringify(planNamed("New")),
      plotmywealth_kept: JSON.stringify([{ id: "kept-2", plan: planNamed("New kept") }]),
      plotmywealth_theme: "notebook",
    });
    moveEarlierNames(box, NAMES);
    expect(listKept(box).map(({ plan }) => plan.settings.name)).toEqual(["New", "New kept", "Old kept", "Old"]);
    expect(box.map.get("plotmywealth_theme")).toBe("notebook");
    expect([...box.map.keys()].some((key) => key.startsWith(EARLIER_PREFIX))).toBe(false);
  });

  it("leaves everything in place when there is no room", () => {
    const start = { [old("plan")]: JSON.stringify(planNamed("Mine")), [old("theme")]: "chalk" };
    const box = boxOf(start, false);
    moveEarlierNames(box, NAMES);
    expect(Object.fromEntries(box.map)).toEqual(start);
  });

  it("still opens a plan file that carries the earlier name", () => {
    const file = JSON.parse(serializePlanExport(planNamed("Mine"))) as Record<string, unknown>;
    const parsed = parsePlanImport(JSON.stringify({ ...file, app: EARLIER_PREFIX }));
    expect(parsed.ok && parsed.plan.settings.name).toBe("Mine");
  });
});
