import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../../engine";
import { dropUnsaved, holdUnsaved, takeUnsaved } from "../unsaved";

describe("a change held while the page closes", () => {
  let box: Record<string, string>;
  beforeEach(() => {
    box = {};
    vi.stubGlobal("window", { sessionStorage: {
      getItem: (key: string) => box[key] ?? null,
      setItem: (key: string, value: string) => { box[key] = value; },
      removeItem: (key: string) => { delete box[key]; },
    } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("comes back once, with the plan it belongs to", () => {
    const plan = getDefaultPlan();
    holdUnsaved("p1", plan);
    expect(takeUnsaved()).toEqual({ planId: "p1", plan });
    expect(takeUnsaved()).toBeNull();
  });

  it("is dropped after a save, and ignored when it can't be read", () => {
    holdUnsaved("p1", getDefaultPlan());
    dropUnsaved();
    expect(box).toEqual({});
    box["plotmywealth_unsaved"] = '{"planId":"p1","plan":{}}';
    expect(takeUnsaved()).toBeNull();
  });
});
