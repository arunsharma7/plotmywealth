import { describe, expect, it } from "vitest";
import { runHistoricalSimulation, runMonteCarloSimulation, runProjection } from "../../engine";
import { EARLIER_ID, listKept, updateKept } from "../kept";
import { LOCAL_STORAGE_KEY, parsePlanImport, serializePlanExport } from "../local";
/** A plan as earlier versions of the app saved it. Never change the file: people have plans like this. */
import raw from "./fixtures/plan-first-format.json?raw";

describe("plans saved by earlier versions", () => {
  it("open and save again without losing or changing anything", () => {
    const box: Record<string, string> = { [LOCAL_STORAGE_KEY]: raw };
    const storage = {
      getItem: (key: string) => box[key] ?? null,
      setItem: (key: string, value: string) => { box[key] = value; },
      removeItem: (key: string) => { delete box[key]; },
    };
    const [{ plan }] = listKept(storage);
    updateKept(EARLIER_ID, plan, storage);
    expect(Object.keys(box)).toEqual([LOCAL_STORAGE_KEY]);
    expect(JSON.parse(box[LOCAL_STORAGE_KEY])).toEqual(JSON.parse(raw));

    const file = parsePlanImport(serializePlanExport(plan));
    expect(file.ok && file.plan).toEqual(JSON.parse(raw));
  });

  it("run in every mode", () => {
    const plan = JSON.parse(raw);
    const years = runProjection(plan);
    expect(years).toHaveLength(45);
    expect(years.every((year) => Number.isFinite(year.netWorth) && year.taxes >= 0)).toBe(true);
    expect(runMonteCarloSimulation(plan, 50).years).toHaveLength(45);
    expect(runHistoricalSimulation(plan).runs).toHaveLength(54);
    expect(plan).toEqual(JSON.parse(raw));
  });
});
