import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine/defaults";
import { runProjection } from "../../engine/projection";
import {
  EXPORT_SCHEMA_VERSION,
  parsePlanImport,
  serializePlanExport,
} from "../local";

describe("local storage & JSON import/export", () => {
  it("still opens and projects a plan saved without the newer settings", () => {
    const old = getDefaultPlan();
    delete old.settings.socialSecurityAmount;
    delete old.settings.socialSecurityStartAge;
    delete old.settings.withdrawalRate;
    delete old.income[0].employerMatchPercent;
    const imported = parsePlanImport(JSON.stringify(old));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const years = runProjection(imported.plan);
      expect(years).toHaveLength(61);
      expect(years.every((year) => Number.isFinite(year.netWorth) && year.socialSecurity === 0)).toBe(true);
    }
  });

  it("serializes and re-imports a versioned export envelope", () => {
    const plan = getDefaultPlan();
    plan.settings.name = "Retirement 2050";

    const json = serializePlanExport(plan);
    const parsedEnvelope = JSON.parse(json) as { schemaVersion: number; app: string; exportedAt: string };
    expect(parsedEnvelope.schemaVersion).toBe(EXPORT_SCHEMA_VERSION);
    expect(parsedEnvelope.app).toBe("Plot My Wealth");
    expect(typeof parsedEnvelope.exportedAt).toBe("string");

    const imported = parsePlanImport(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.plan.settings.name).toBe("Retirement 2050");
      expect(imported.plan.accounts.length).toBe(plan.accounts.length);
    }
  });

  it("accepts raw PlanData JSON objects", () => {
    const plan = getDefaultPlan();
    const imported = parsePlanImport(JSON.stringify(plan));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.plan.settings.filingStatus).toBe(plan.settings.filingStatus);
    }
  });

  it("rejects malformed JSON, unsupported schema versions, and missing fields", () => {
    expect(parsePlanImport("{bad json").ok).toBe(false);
    expect(parsePlanImport("[]").ok).toBe(false);

    const wrongVersion = JSON.stringify({
      schemaVersion: 99,
      app: "Plot My Wealth",
      plan: getDefaultPlan(),
    });
    const wrongVersionResult = parsePlanImport(wrongVersion);
    expect(wrongVersionResult.ok).toBe(false);
    if (!wrongVersionResult.ok) {
      expect(wrongVersionResult.error).toContain("Unsupported schema version");
    }

    const missingArrays = JSON.stringify({
      settings: getDefaultPlan().settings,
      accounts: [],
    });
    expect(parsePlanImport(missingArrays).ok).toBe(false);

    const badFiling = getDefaultPlan() as unknown as Record<string, unknown>;
    badFiling.settings = { ...(badFiling.settings as Record<string, unknown>), filingStatus: "other" };
    expect(parsePlanImport(JSON.stringify(badFiling)).ok).toBe(false);
  });
});
