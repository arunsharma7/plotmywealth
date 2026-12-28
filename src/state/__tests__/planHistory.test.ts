import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine/defaults";
import type { PlanData } from "../../types";
import {
  canRedo,
  canUndo,
  createPlanHistory,
  pushPlanState,
  redoPlanState,
  replacePlanState,
  undoPlanState,
} from "../planHistory";

function namedPlan(name: string): PlanData {
  const plan = getDefaultPlan();
  return { ...plan, settings: { ...plan.settings, name } };
}

describe("planHistory", () => {
  it("tracks push, undo, and redo cleanly", () => {
    let history = createPlanHistory(namedPlan("v0"));
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);

    history = pushPlanState(history, namedPlan("v1"));
    history = pushPlanState(history, namedPlan("v2"));
    expect(history.present.settings.name).toBe("v2");
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(false);

    history = undoPlanState(history);
    expect(history.present.settings.name).toBe("v1");
    expect(canRedo(history)).toBe(true);

    history = undoPlanState(history);
    expect(history.present.settings.name).toBe("v0");
    expect(canUndo(history)).toBe(false);
    expect(undoPlanState(history)).toBe(history);

    history = redoPlanState(history);
    expect(history.present.settings.name).toBe("v1");
  });

  it("clears redo stack when branching after undo", () => {
    let history = createPlanHistory(namedPlan("v0"));
    history = pushPlanState(history, namedPlan("v1"));
    history = pushPlanState(history, namedPlan("v2"));
    history = undoPlanState(history);

    history = pushPlanState(history, namedPlan("v1b"));
    expect(history.present.settings.name).toBe("v1b");
    expect(canRedo(history)).toBe(false);
    expect(redoPlanState(history)).toBe(history);
  });

  it("enforces maxDepth and ignores identical object references", () => {
    const initial = namedPlan("v0");
    let history = createPlanHistory(initial, 3);
    expect(pushPlanState(history, initial)).toBe(history);

    history = pushPlanState(history, namedPlan("v1"));
    history = pushPlanState(history, namedPlan("v2"));
    history = pushPlanState(history, namedPlan("v3"));
    history = pushPlanState(history, namedPlan("v4"));

    expect(history.past.map((item) => item.settings.name)).toEqual(["v1", "v2", "v3"]);
    expect(history.present.settings.name).toBe("v4");
  });

  it("resets history on replacePlanState", () => {
    let history = createPlanHistory(namedPlan("v0"));
    history = pushPlanState(history, namedPlan("v1"));
    history = undoPlanState(history);

    const loaded = namedPlan("cloud-plan");
    history = replacePlanState(history, loaded);
    expect(history.present.settings.name).toBe("cloud-plan");
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
  });
});
