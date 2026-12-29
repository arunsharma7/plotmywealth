import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyChanges, gainsRoom, getDefaultPlan, RULES_2027, runRealMarketSimulation, runProjection, simulationToday, snapshotsToday } from "../../engine";
import type { PlanData } from "../../types";
import { AbroadView } from "../abroad/AbroadView";
import { EstateView } from "../estate/EstateView";
import { PlanReport } from "../reports/PlanReport";
import { coverYears } from "../taxes/taxes";
import { HealthView } from "../taxes/HealthView";

const nothing = () => undefined;
const shown = (plan: PlanData) => ({
  plan, snapshots: snapshotsToday(runProjection(plan), plan.settings), simulation: simulationToday(runRealMarketSimulation(plan, 20), plan.settings),
});

describe("limits after the death of a partner", () => {
  it("are those of one person: gains at 0%, the health credit and the poverty line", () => {
    const plan = getDefaultPlan();
    plan.settings = {
      ...plan.settings, currentYear: 2027, currentAge: 62, partnerAge: 62, retirementAge: 62, maxAge: 70, inflationRate: 0, expectedReturn: 0,
      stockAllocation: 1, bondAllocation: 0, filingStatus: "marriedFilingJointly", socialSecurityAmount: 0, stateTaxRate: undefined,
      health: { premium: 12_000 }, alone: { age: 63, spendingShare: 0.7 },
    };
    const years = runProjection(plan);
    // A year without other income, so that the whole room shows.
    const widowed = { ...years.find((year) => year.age === 63)!, taxableOrdinary: 0, taxableGains: 0, adjustedGross: 0 };
    widowed.health = { ...widowed.health, credit: 0 };
    const single = { ...plan, settings: { ...plan.settings, filingStatus: "single" as const, partnerAge: undefined, alone: undefined } };
    expect(gainsRoom(plan, widowed)).toBeCloseTo(gainsRoom(single, widowed), 6);
    expect(gainsRoom(plan, widowed)).toBeGreaterThan(RULES_2027.gains.single[0]);
    expect(gainsRoom({ ...plan, settings: { ...plan.settings, alone: undefined } }, widowed)).toBeGreaterThan(gainsRoom(plan, widowed));

    const rows = coverYears(plan, years);
    expect(rows.find((row) => row.age === 62)).toMatchObject({ household: 2, limit: 86_560, line: 21_640 });
    expect(rows.find((row) => row.age === 63)).toMatchObject({ household: 1, limit: 63_840, line: 15_960 });
  });
});

describe("the estate page", () => {
  const page = (state?: "WA" | "none") => {
    const plan = getDefaultPlan();
    plan.settings.estate = { state };
    return renderToStaticMarkup(<EstateView {...shown(plan)} onSettings={nothing} onPlan={nothing} onVersion={nothing} />);
  };

  it("calls a thing bought later a planned purchase, and an overseas one overseas", () => {
    const plan = getDefaultPlan();
    const { currentYear } = plan.settings;
    plan.realAssets = [
      { id: "later", assetType: "house", name: "Later home", purchaseYear: currentYear + 2, purchasePrice: 200_000, currentValue: 0, growthRate: 0 },
      { id: "abroad", assetType: "overseas", name: "Flat abroad", purchaseYear: currentYear - 5, purchasePrice: 100_000, currentValue: 150_000, growthRate: 0 },
    ];
    const markup = renderToStaticMarkup(<EstateView {...shown(plan)} onSettings={nothing} onPlan={nothing} onVersion={nothing} />);
    expect(markup).toContain("Later home");
    expect(markup).toContain("Planned purchase");
    expect(markup).toContain("Something you own overseas");
  });

  it("says next to the total that state estate tax isn't counted, until a state is picked", () => {
    expect(page()).toContain("before any state estate tax,");
    expect(page()).toContain("Pick your state below");
    expect(page("WA")).not.toContain("before any state estate tax,");
    expect(page("WA")).toContain("Washington estate tax");
    expect(page("none")).not.toContain("before any state estate tax,");
  });
});

describe("the page for life abroad", () => {
  const page = (settings: Partial<PlanData["settings"]>) => {
    const plan = getDefaultPlan();
    plan.settings = { ...plan.settings, retirementAge: 60, abroad: { country: "", fromAge: 60, livingCost: 1, extraTax: 0 }, ...settings };
    return shown(plan);
  };
  const abroad = (settings: Partial<PlanData["settings"]>) => renderToStaticMarkup(<AbroadView {...page(settings)} onChange={nothing} />);

  it("says what ends with the move, and when health coverage has no cost", () => {
    const priced = abroad({ health: { premium: 12_000 }, stateTaxRate: 0.05 });
    expect(priced).toContain("the US credit for health coverage and state tax end.");
    expect(priced).toContain("no cost for health coverage abroad from 65,");
    expect(abroad({ health: undefined })).toContain("no cost for health coverage abroad before 65 and from 65,");
  });

  it("doesn't make the health page say that cover is free", () => {
    const { plan, snapshots } = page({ health: { premium: 12_000 } });
    const health = renderToStaticMarkup(<HealthView plan={plan} snapshots={snapshots} onChange={nothing} onGo={nothing} />);
    expect(health).not.toContain("$0 a year");
    expect(health).toContain("You buy health coverage");
  });
});

describe("a report without names", () => {
  it("leaves out the names of versions, homes and countries", () => {
    const plan = getDefaultPlan();
    plan.settings.abroad = { country: "Atlantis", fromAge: 70, livingCost: 1, extraTax: 0 };
    plan.realAssets = [{ id: "h", assetType: "house", name: "Elm Street 12", purchaseYear: 2010, purchasePrice: 300_000, currentValue: 400_000, growthRate: 0, sellYear: plan.settings.currentYear + 10 }];
    plan.accounts[0].accountName = "Lakeside bank";
    plan.versions = [{ id: "v", name: "If Robin dies", changes: { retirementAge: 60 } }];
    const base = shown(plan);
    const version = applyChanges(plan, plan.versions[0].changes);
    const contenders = [
      { id: "plan", name: "The plan", plan, snapshots: base.snapshots, simulated: base.simulation },
      { id: "v", name: "If Robin dies", plan: version, snapshots: base.snapshots, simulated: base.simulation },
    ];
    const report = (named: boolean) => renderToStaticMarkup(
      <PlanReport {...base} contenders={contenders} parts={new Set(["years", "taxes", "versions", "assumptions"] as const)} named={named} madeOn="today" />,
    );
    for (const name of ["Atlantis", "Elm Street", "Robin", plan.accounts[0].accountName]) {
      expect(report(true), name).toContain(name);
      expect(report(false), name).not.toContain(name);
    }
    expect(report(false)).toContain("Version 1");
    expect(report(false)).toContain("A scenario lasts when");
  });
});
