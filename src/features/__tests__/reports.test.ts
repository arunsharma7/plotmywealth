import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../../engine";
import { withoutPersonal } from "../../ui/errorLog";
import { inMoneyOf } from "../abroad/money";
import { GUIDES, searchGuides } from "../help/guides";
import { problemReport } from "../help/problemReport";
import { guideFromPath, pageFromPath, PAGES } from "../pages";
import { assumptionLines } from "../reports/assumptions";

describe("guides", () => {
  it("point to pages that exist, and have an address of their own", () => {
    for (const guide of GUIDES) for (const item of guide.next) expect(PAGES[item.page], guide.id).toBeDefined();
    expect(pageFromPath("help/roth")).toBe("help");
    expect(guideFromPath("help/roth")).toBe("roth");
    expect(guideFromPath("help")).toBe("");
  });

  it("are found by any word in them", () => {
    expect(searchGuides("penalty 59").map((guide) => guide.id)).toContain("before-65");
    expect(searchGuides("obamacare")[0].id).toBe("before-65");
    expect(searchGuides("mortgage windfall").map((guide) => guide.id)).toContain("life-events");
    expect(searchGuides("overseas")[0].id).toBe("life-events");
    expect(searchGuides("")).toHaveLength(GUIDES.length);
    expect(searchGuides("zebra")).toEqual([]);
  });

  it("take their figures from the rules", () => {
    const text = JSON.stringify(GUIDES);
    for (const figure of ["$63,840", "70%", "124%", "$15,480,000", "$20,000", "$25,500"]) expect(text).toContain(figure);
  });
});

describe("a problem report", () => {
  it("holds no names, ages or amounts", () => {
    const plan = getDefaultPlan();
    plan.settings.name = "Secret name";
    plan.accounts[0].accountName = "Hidden bank";
    plan.accounts[0].startingBalance = 654_321;
    const globals = globalThis as { window?: unknown };
    const before = globals.window;
    globals.window = { innerWidth: 390, innerHeight: 844 };
    try {
      const report = problemReport(plan, "home", false);
      for (const secret of ["Secret", "Hidden", "654321", "58800", "120000"]) expect(report).not.toContain(secret);
      expect(JSON.parse(report).plan.accounts["401k"]).toBe(1);
    } finally {
      globals.window = before;
    }
  });

  it("cleans the text of errors", () => {
    expect(withoutPersonal('Failed for me@example.com at http://10.0.0.5:8095/api with "Checking" 12,345.67'))
      .toBe("Failed for [email] at [server]/api with [text] [number]");
  });
});

describe("a report", () => {
  it("lists only the assumptions in use", () => {
    const plan = getDefaultPlan();
    const labels = (item: typeof plan) => assumptionLines(item).map(([label]) => label);
    expect(labels(plan)).not.toContain("Life abroad");
    plan.settings.abroad = { country: "Portugal", fromAge: 66, livingCost: 0.8, extraTax: 0.1 };
    expect(assumptionLines(plan).find(([label]) => label === "Life abroad")?.[1]).toBe("Portugal from 66, costs at 80%, 10% extra tax");
  });
});

describe("money of another country", () => {
  const abroad = { country: "Portugal", fromAge: 66, livingCost: 1, extraTax: 0, currency: "EUR", rate: 1.1 };
  it("shows once there is a rate", () => {
    expect(inMoneyOf(abroad, 44_000)).toBe("€40,000 at today's rate");
    expect(inMoneyOf({ ...abroad, rate: undefined }, 44_000)).toBeNull();
    expect(inMoneyOf({ ...abroad, currency: "EU" }, 44_000)).toBeNull();
  });
});
