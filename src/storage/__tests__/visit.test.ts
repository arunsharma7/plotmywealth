import { beforeEach, describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine/defaults";
import type { PlanData } from "../../types";
import { EARLIER_ID, KEPT_KEY, dropKept, keepPlan, listKept, updateKept } from "../kept";
import { LOCAL_STORAGE_KEY } from "../local";
import firstExample from "./fixtures/first-example.json";
import { AWAY_LIMIT_MS, clearVisit, findVisit, hasVisitExpired, saveVisit, touchVisit, VISIT_KEY } from "../visit";

function memory() {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => { data[key] = value; },
    removeItem: (key: string) => { delete data[key]; },
  };
}

function named(name: string): PlanData {
  const plan = getDefaultPlan();
  return { ...plan, settings: { ...plan.settings, name, currentAge: 51 } };
}

const NOW = 1_800_000_000_000;
let tab = memory();
let device = memory();
beforeEach(() => { tab = memory(); device = memory(); });
const browser = () => ({ tab, device, app: false });
const app = () => ({ tab, device, app: true });

describe("a visit without an account", () => {
  it("is kept in the tab only, and survives a reload", () => {
    saveVisit({ plan: named("Mine") }, browser(), NOW);
    expect(Object.keys(device.data)).toEqual([]);
    expect(findVisit(browser(), NOW + 1000)).toMatchObject({ state: "open", visit: { plan: { settings: { name: "Mine" } } } });
    expect(findVisit({ ...browser(), tab: memory() }, NOW + 1000)).toEqual({ state: "none" });
  });

  it("asks first when a tab comes back after half an hour, and loses nothing by asking", () => {
    saveVisit({ plan: named("Mine") }, browser(), NOW);
    expect(findVisit(browser(), NOW + AWAY_LIMIT_MS).state).toBe("open");
    expect(findVisit(browser(), NOW + AWAY_LIMIT_MS + 1)).toMatchObject({ state: "away", at: NOW });
    touchVisit(browser(), NOW + AWAY_LIMIT_MS + 2);
    expect(findVisit(browser(), NOW + AWAY_LIMIT_MS + 3).state).toBe("open");
    expect(findVisit(browser(), NOW - 3_600_000).state).toBe("away");
  });

  it("outlives a home screen app that the phone ended, for half an hour", () => {
    saveVisit({ plan: named("Mine") }, app(), NOW);
    expect(Object.keys(tab.data)).toEqual([]);
    expect(findVisit({ ...app(), tab: memory() }, NOW + AWAY_LIMIT_MS).state).toBe("open");
    expect(hasVisitExpired(app(), NOW + AWAY_LIMIT_MS + 1)).toBe(true);
    expect(findVisit(app(), NOW + AWAY_LIMIT_MS + 1)).toEqual({ state: "none" });
    expect(device.data).toEqual({});
  });

  it("of an app is not shown in a tab, and is cleaned up there once it is over", () => {
    saveVisit({ plan: named("Mine") }, app(), NOW);
    expect(findVisit(browser(), NOW + 1)).toEqual({ state: "none" });
    expect(device.data[VISIT_KEY]).toBeDefined();
    findVisit(browser(), NOW + AWAY_LIMIT_MS + 1);
    expect(device.data).toEqual({});
  });

  it("keeps half-filled answers, next to a plan", () => {
    const answers = { age: 44, yearlyPay: 90_000, monthlySpending: 4_000, savings: 10_000, savingsKind: "cash" as const, retirementAge: 66 };
    saveVisit({ plan: named("Mine") }, browser(), NOW);
    saveVisit({ answers }, browser(), NOW);
    expect(findVisit(browser(), NOW)).toMatchObject({ visit: { answers, plan: { settings: { name: "Mine" } } } });
  });

  it("ignores the example, broken data and blocked storage", () => {
    saveVisit({ plan: getDefaultPlan() }, browser(), NOW);
    expect(findVisit(browser(), NOW)).toEqual({ state: "none" });
    tab.data[VISIT_KEY] = "{broken";
    expect(findVisit(browser(), NOW)).toEqual({ state: "none" });
    expect(findVisit({ tab: null, device: null, app: false }, NOW)).toEqual({ state: "none" });
    clearVisit(browser());
    expect(tab.data).toEqual({});
  });
});

describe("plans that wait on this device", () => {
  it("finds the plan of an earlier version and leaves it as it was", () => {
    const before = JSON.stringify(named("From before"));
    device.data[LOCAL_STORAGE_KEY] = before;
    expect(listKept(device)).toMatchObject([{ id: EARLIER_ID, plan: { settings: { name: "From before" } } }]);
    findVisit(browser(), NOW + 10 * AWAY_LIMIT_MS);
    saveVisit({ plan: named("New") }, app(), NOW);
    clearVisit(app());
    expect(device.data).toEqual({ [LOCAL_STORAGE_KEY]: before });
  });

  it("doesn't take an unchanged example for somebody's plan, and does as soon as anything in it was changed", () => {
    const stored = (change: (plan: PlanData) => void, from: unknown = firstExample) => {
      const plan = structuredClone(from) as PlanData;
      change(plan);
      device.data[LOCAL_STORAGE_KEY] = JSON.stringify(plan);
      return listKept(device).length;
    };
    expect(stored(() => undefined)).toBe(0);
    expect(stored(() => undefined, getDefaultPlan())).toBe(0);
    expect(stored((plan) => { plan.accounts[0].startingBalance += 1; })).toBe(1);
    expect(stored((plan) => { plan.settings.stateTaxRate = 0.05; }, getDefaultPlan())).toBe(1);
    expect(stored((plan) => { plan.versions = [{ id: "a", name: "A", changes: {} }]; }, getDefaultPlan())).toBe(1);
  });

  it("holds several, and changes or drops only the one that is meant", () => {
    device.data[LOCAL_STORAGE_KEY] = JSON.stringify(named("From before"));
    const a = keepPlan(named("A"), device, "a");
    const b = keepPlan(named("B"), device, "b");
    expect([a, b]).toEqual(["a", "b"]);
    updateKept("a", named("A2"), device);
    expect(listKept(device).map((item) => item.plan.settings.name)).toEqual(["From before", "A2", "B"]);
    dropKept(EARLIER_ID, device);
    dropKept("b", device);
    expect(listKept(device).map((item) => item.plan.settings.name)).toEqual(["A2"]);
    updateKept("b", named("Back?"), device);
    dropKept("a", device);
    expect(device.data).toEqual({});
  });

  it("says when there is no room, and reads past broken entries", () => {
    const full = { ...memory(), setItem: () => { throw new Error("quota"); } };
    expect(keepPlan(named("A"), full)).toBeNull();
    device.data[KEPT_KEY] = JSON.stringify([{ id: "x", plan: {} }, null, { id: "y", plan: named("Y") }]);
    expect(listKept(device).map((item) => item.id)).toEqual(["y"]);
  });
});
