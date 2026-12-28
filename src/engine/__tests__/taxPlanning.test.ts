import { describe, expect, it } from "vitest";
import type { AccountType, DefinedContributionAccount, PlanData } from "../../types";
import { bestTrial, conversionSpans, gainOf, harvestSpan, inheritedGainOf, outcomeOf, taxMoves, tryConversions, tryMixes, withMoves, WORTH_IT } from "../advice";
import { taxStillOwed } from "../afterTax";
import { getDefaultPlan } from "../defaults";
import { agePrice, coverNeeds, creditLimit, expectedShare, medicarePremium, premiumCredit } from "../health";
import { CONVERTED_ACCOUNT_ID } from "../prepare";
import { runProjection } from "../projection";
import { RULES_2027 } from "../rules";
import { seniorDeduction, taxBill } from "../tax";

// Hand-worked cases. Inflation and returns are zero and the filer is single unless a case says otherwise.
// They start in 2030, after the extra deduction of 2025 to 2028 has ended.

function makePlan(settings: Partial<PlanData["settings"]>, parts: Partial<PlanData> = {}): PlanData {
  return {
    settings: {
      name: "Case", currentYear: 2030, currentAge: 65, retirementAge: 65, maxAge: 69, inflationRate: 0,
      investmentReturnMode: "fixed", expectedReturn: 0, stockAllocation: 1, bondAllocation: 0,
      withdrawalStrategy: "fixedPercent", monteCarloRuns: 10, filingStatus: "single", ...settings,
    },
    accounts: [], income: [], expenses: [], liabilities: [], realAssets: [], cashFlowPriorities: [], ...parts,
  };
}

function account(id: string, accountType: AccountType, startingBalance: number): DefinedContributionAccount {
  const roth = accountType === "RothIRA" || accountType === "TFSA";
  const deferred = accountType === "401k" || accountType === "IRA" || accountType === "RRSP";
  return {
    ...getDefaultPlan().accounts[0],
    id, accountType, startingBalance, accountName: id, isRoth: roth,
    rmdType: deferred ? "own" : "none", earlyWithdrawalPenaltyEnabled: deferred,
  };
}

function spending(amount: number): PlanData["expenses"] {
  return [{
    id: "living", name: "Living", category: "other", amount, currencyMode: "todaysCurrency",
    startYear: 2026, changeMode: "none", isEssential: true,
  }];
}

const extras = (amount: number): PlanData["expenses"][number] => ({ ...spending(amount)[0], id: "extras", isEssential: false });
const brokerage = (balance: number, basis: number) => ({ ...account("brokerage", "AfterTax", balance), costBasis: basis });

describe("the health credit", () => {
  it("follows the 2027 steps", () => {
    // 40,000 is 2.506 times 15,960: 8.66% + 1.56% x (2.506 - 2.5) / 0.5 = 8.680% of income, or 3,471.82.
    expect(expectedShare(40_000, 15_960, RULES_2027)).toBeCloseTo(0.0867955, 6);
    expect(premiumCredit(12_000, 40_000, 1, RULES_2027, 1)).toBeCloseTo(12_000 - 3471.82, 1);
    expect(expectedShare(20_000, 15_960, RULES_2027)).toBe(0.0215);
  });

  it("ends one dollar above four times the poverty line, and doesn't start below it", () => {
    expect(creditLimit(1, RULES_2027, 1)).toBeCloseTo(63_840, 6);
    expect(creditLimit(2, RULES_2027, 1)).toBeCloseTo(86_560, 6);
    expect(premiumCredit(12_000, 63_840, 1, RULES_2027, 1)).toBeCloseTo(12_000 - 63_840 * 0.1022, 6);
    expect(premiumCredit(12_000, 63_841, 1, RULES_2027, 1)).toBe(0);
    expect(premiumCredit(12_000, 15_000, 1, RULES_2027, 1)).toBe(0);
  });

  it("is never more than the premium costs", () => {
    expect(premiumCredit(1000, 60_000, 1, RULES_2027, 1)).toBe(0);
  });
});

describe("who needs cover", () => {
  const settings = makePlan({ filingStatus: "marriedFilingJointly", retirementAge: 60, health: { premium: 9000, medicare: true } }).settings;
  it("counts each person until 65, then on Medicare", () => {
    expect(coverNeeds(settings, 59, 58)).toEqual({ buying: [], onMedicare: 0, household: 2 });
    expect(coverNeeds(settings, 62, 60)).toEqual({ buying: [62, 60], onMedicare: 0, household: 2 });
    expect(coverNeeds(settings, 66, 64)).toEqual({ buying: [64], onMedicare: 1, household: 2 });
  });
});

describe("Medicare premiums", () => {
  it("rise in steps with income", () => {
    expect(medicarePremium(112_000, "single", RULES_2027, 1)).toBeCloseTo(209.4 * 12, 6);
    expect(medicarePremium(150_000, "single", RULES_2027, 1)).toBeCloseTo((209.4 + 209.4 + 39.7) * 12, 6);
    expect(medicarePremium(800_000, "marriedFilingJointly", RULES_2027, 1)).toBeCloseTo((209.4 + 502.4 + 96.4) * 12, 6);
  });

  it("go by income two years back", () => {
    const plan = makePlan({ currentAge: 70, retirementAge: 65, maxAge: 74, health: { medicare: true }, conversion: { amount: 150_000, fromAge: 71, toAge: 71 } }, {
      accounts: [account("cash", "CashBalance", 900_000), { ...account("ira", "IRA", 400_000), rmdType: "none" }], expenses: spending(10_000),
    });
    expect(runProjection(plan).map((year) => Math.round(year.health.medicare / 12))).toEqual([209, 209, 209, 459, 209]);
  });
});

describe("a year that buys its own cover", () => {
  it("withdraws for the premium, less the credit that this withdrawal leaves", () => {
    const plan = makePlan({ currentAge: 60, retirementAge: 60, maxAge: 60, health: { premium: 12_000 } }, {
      accounts: [account("ira", "IRA", 500_000)], expenses: spending(30_000),
    });
    const [year] = runProjection(plan);
    expect(year.health.credit).toBeCloseTo(premiumCredit(12_000, year.withdrawals, 1, RULES_2027, 1), 4);
    expect(year.health.credit).toBeGreaterThan(5000);
    expect(year.expenses).toBeCloseTo(30_000 + 12_000 - year.health.credit, 4);
    expect(year.withdrawals).toBeCloseTo(year.expenses + year.taxes, 3);
  });
});

describe("Roth conversions", () => {
  const plan = makePlan({ maxAge: 66, conversion: { amount: 30_000, fromAge: 65, toAge: 65 } }, {
    accounts: [account("cash", "CashBalance", 100_000), account("ira", "IRA", 200_000)], expenses: spending(10_000),
  });
  it("are taxed now and leave the account for a Roth", () => {
    // 30,000 less the deduction of 18,700 at 65 leaves 11,300 at 10%.
    const [first, second] = runProjection(plan);
    expect(first.converted).toBe(30_000);
    expect(first.taxes).toBeCloseTo(1130, 6);
    expect(first.accounts.cash).toBeCloseTo(88_870, 6);
    expect(first.accounts).toMatchObject({ ira: 170_000, [CONVERTED_ACCOUNT_ID]: 30_000 });
    expect(first.withdrawalsBy.deferred).toBe(0);
    expect(second.converted).toBe(0);
  });

  it("use the plan's own Roth IRA, and stop when nothing is left", () => {
    const own = { ...plan, accounts: [...plan.accounts, account("roth", "RothIRA", 5000)] };
    own.settings = { ...plan.settings, conversion: { amount: 900_000, fromAge: 65, toAge: 70 } };
    const [first] = runProjection(own);
    expect(first.converted).toBe(200_000);
    expect(first.accounts.roth + first.withdrawalsBy.taxFree).toBeCloseTo(205_000, 3);
    expect(first.accounts).not.toHaveProperty(CONVERTED_ACCOUNT_ID);
  });
});

describe("gains at the 0% rate", () => {
  it("are taken up to the limit, and aren't taxed again", () => {
    // The 0% rate reaches 51,050 of taxable income. With the unused deduction of 16,600 that is 67,650.
    const parts = { accounts: [account("cash", "CashBalance", 100_000), brokerage(300_000, 100_000)], expenses: spending(20_000) };
    const [first] = runProjection(makePlan({ currentAge: 60, retirementAge: 60, maxAge: 60, harvest: { fromAge: 60, toAge: 60 } }, parts));
    expect(first.harvested).toBeCloseTo(67_650, 4);
    expect(first.taxes).toBeCloseTo(0, 6);
    expect(first.accounts.brokerage).toBe(300_000);
  });

  it("stop at the gain there is", () => {
    const parts = { accounts: [account("cash", "CashBalance", 100_000), brokerage(100_000, 70_000)], expenses: spending(20_000) };
    const years = runProjection(makePlan({ currentAge: 60, retirementAge: 60, maxAge: 61, harvest: { fromAge: 60, toAge: 61 } }, parts));
    expect(years.map((year) => year.harvested)).toEqual([30_000, 0]);
  });

  it("don't cost the whole health credit", () => {
    const parts = { accounts: [account("ira", "IRA", 400_000), brokerage(300_000, 100_000)], expenses: spending(30_000) };
    const [year] = runProjection(makePlan({
      currentAge: 60, retirementAge: 60, maxAge: 60, harvest: { fromAge: 60, toAge: 60 }, health: { premium: 12_000 }, drawMix: { amount: 20_000, fromAge: 60 },
    }, parts));
    expect(year.harvested).toBeGreaterThan(0);
    expect(year.health.credit).toBeGreaterThan(0);
  });
});

describe("the order of withdrawals", () => {
  const parts = { accounts: [account("ira", "IRA", 100_000), brokerage(100_000, 100_000), account("roth", "RothIRA", 50_000)], expenses: spending(15_000) };
  const taken = (settings: Partial<PlanData["settings"]>, age = 62) => {
    const [year] = runProjection(makePlan({ currentAge: age, retirementAge: age, maxAge: age, ...settings }, parts));
    return Object.fromEntries(Object.entries(year.withdrawalsBy).map(([kind, amount]) => [kind, Math.round(amount)]));
  };
  it("is brokerage first unless the plan says otherwise", () => {
    expect(taken({})).toEqual({ cash: 0, taxable: 15_000, deferred: 0, taxFree: 0 });
    expect(taken({ drawOrder: "deferredFirst" })).toEqual({ cash: 0, taxable: 0, deferred: 15_000, taxFree: 0 });
  });
  it("can mix in a yearly amount from the 401(k)", () => {
    expect(taken({ drawMix: { amount: 10_000, fromAge: 60 } })).toEqual({ cash: 0, taxable: 5000, deferred: 10_000, taxFree: 0 });
    expect(taken({ drawMix: { amount: 10_000, fromAge: 63 } })).toEqual({ cash: 0, taxable: 15_000, deferred: 0, taxFree: 0 });
  });
  it("never pays a penalty while the brokerage lasts", () => {
    expect(taken({ drawOrder: "deferredFirst" }, 55).deferred).toBe(0);
    expect(taken({ drawMix: { amount: 10_000, fromAge: 50 } }, 55).deferred).toBe(0);
  });
});

describe("spending that follows savings", () => {
  const spend = (spendShare: number, savings = 500_000) => runProjection(makePlan({ maxAge: 65, spendShare }, {
    accounts: [account("cash", "CashBalance", savings)], expenses: [...spending(10_000), extras(20_000)],
  }))[0];
  it("cuts or raises extras, never must-haves", () => {
    expect(spend(0.04)).toMatchObject({ expenses: 20_000, trimmed: 10_000 });
    expect(spend(0.05)).toMatchObject({ expenses: 25_000 });
    expect(spend(0.2)).toMatchObject({ expenses: 40_000, trimmed: -10_000 });
    expect(spend(0.04, 100_000)).toMatchObject({ expenses: 10_000, trimmed: 20_000 });
  });
});

describe("everything at once", () => {
  it("still accounts for every dollar", () => {
    const plan = getDefaultPlan();
    Object.assign(plan.settings, {
      inflationRate: 0.03, health: { premium: 11_000, medicare: true }, conversion: { amount: 25_000, fromAge: 61, toAge: 72 },
      harvest: { fromAge: 60, toAge: 64 }, drawMix: { amount: 15_000, fromAge: 60 }, stateTaxRate: 0.05,
    });
    for (const year of runProjection(plan)) {
      const inflow = year.income + year.saleProceeds + year.withdrawals + year.shortfall;
      const outflow = year.expenses + year.loanPayments + year.taxes + year.contributions + year.leftover;
      expect(inflow, `age ${year.age}`).toBeCloseTo(outflow, 2);
    }
  });
});

describe("advice", () => {
  const plan = makePlan({ currentAge: 60, retirementAge: 60, maxAge: 95, inflationRate: 0.03, expectedReturn: 0.07, stockAllocation: 0.6, bondAllocation: 0.4, socialSecurityAmount: 30_000 }, {
    accounts: [account("ira", "IRA", 1_500_000), brokerage(500_000, 250_000)], expenses: spending(60_000),
  });

  it("only offers moves that leave more after tax, best first", () => {
    const moves = taxMoves(plan);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.map((move) => move.gain)).toEqual(moves.map((move) => move.gain).sort((a, b) => b - a));
    for (const move of moves) {
      expect(gainOf(outcomeOf(withMoves(plan, move.moves)), outcomeOf(plan))).toBeCloseTo(move.gain, 4);
    }
  });

  it("doesn't offer what the plan already does", () => {
    const done = withMoves(plan, { conversion: { amount: 10_000, fromAge: 65, toAge: 70 }, drawMix: { amount: 10_000, fromAge: 60 }, harvest: { fromAge: 60, toAge: 64 } });
    expect(taxMoves(done)).toEqual([]);
  });

  it("has nothing to say without a 401(k) or brokerage account", () => {
    const bare = { ...plan, accounts: [account("cash", "CashBalance", 900_000)] };
    expect(tryConversions(bare)).toEqual([]);
    expect(tryMixes(bare)).toBeNull();
    expect(taxMoves(bare)).toEqual([]);
  });

  it("looks at the years before 65 and before required withdrawals apart", () => {
    expect(conversionSpans(plan)).toEqual([{ fromAge: 60, toAge: 64 }, { fromAge: 65, toAge: 74 }]);
    expect(conversionSpans(makePlan({ currentAge: 80, retirementAge: 65, maxAge: 90 }))).toEqual([]);
  });

  it("counts what is left in a 401(k) after the plan's own tax", () => {
    const accounts = [{ ...account("ira", "IRA" as const, 200_000), rmdType: "none" as const }, account("roth", "RothIRA", 100_000)];
    // 20,000 a year for ten years is 1,300 over the deduction of 18,700, at 10%.
    const alone = outcomeOf(makePlan({ maxAge: 65 }, { accounts }));
    expect(alone.worth).toBeCloseTo(300_000 - 1300, 6);
    expect(alone.rateOnRest).toBeCloseTo(0.0065, 6);
    // On top of a pension that uses up the deduction and the 10% bracket, it is taxed at 12%.
    const pension = [{
      id: "pension", incomeType: "pension" as const, name: "Pension", owner: "me" as const, startYear: 2026, amount: 31_500,
      currencyMode: "todaysCurrency" as const, changeMode: "none" as const, isTaxable: true,
    }];
    const withPension = makePlan({ maxAge: 65 }, { accounts, income: pension, expenses: spending(31_500 - 1280) });
    expect(outcomeOf(withPension).rateOnRest).toBeCloseTo(0.12, 6);
  });
});

describe("an independent check of these rules", () => {
  const couple = { filingStatus: "marriedFilingJointly", partnerAge: 60, currentAge: 60, retirementAge: 60, maxAge: 64 } as const;

  it("takes no more than it needs when the bills fit under the credit limit", () => {
    // 76,503 - 4,684 of tax - 7,819 of cover after the credit = 64,000. The limit is 86,560.
    const plan = makePlan({ ...couple, health: { premium: 16_000 } }, { accounts: [account("ira", "IRA", 2_000_000)], expenses: spending(64_000) });
    const [year] = runProjection(plan);
    expect(year.withdrawals).toBeCloseTo(76_503, -1);
    expect(year.taxes).toBeCloseTo(4684, -1);
    expect(year.health.premium - year.health.credit).toBeCloseTo(7819, -1);
    expect(year.shortfall).toBe(0);
  });

  it("finds the smallest withdrawal that a plain search finds", () => {
    for (const filingStatus of ["single", "marriedFilingJointly"] as const) {
      const people = filingStatus === "single" ? 1 : 2;
      const [deduction, brackets, limit] = people === 1
        ? [16_600, [[12_800, 0.10], [52_025, 0.12], [109_125, 0.22], [208_325, 0.24]], 63_840] as const
        : [33_200, [[25_600, 0.10], [104_050, 0.12], [218_250, 0.22], [416_650, 0.24]], 86_560] as const;
      const taxOn = (income: number): number => {
        let from = 0;
        let tax = 0;
        for (const [to, rate] of brackets) {
          tax += Math.max(0, Math.min(income - deduction, to) - from) * rate;
          from = to;
        }
        return tax;
      };
      for (const premium of [8000, 12_000, 16_000, 20_000]) {
        const full = premium * people;
        const keeps = (income: number): number => income - taxOn(income) - full + premiumCredit(full, income, people, RULES_2027, 1);
        // The last 8,000 of spending that still fits under the limit.
        for (let bills = keeps(limit) - 8000; bills < keeps(limit) + 1000; bills += 750) {
          let plain = 0;
          while (keeps(plain) < bills) plain += 5;
          const plan = makePlan(
            { ...couple, maxAge: 60, filingStatus, partnerAge: people === 1 ? undefined : 60, health: { premium } },
            { accounts: [account("ira", "IRA", 2_000_000)], expenses: spending(bills) },
          );
          expect(Math.abs(runProjection(plan)[0].withdrawals - plain), `${filingStatus}, ${premium}, ${bills}`).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it("sees no gain in a conversion that saves nothing", () => {
    const benefit = {
      id: "ss", incomeType: "socialSecurity" as const, name: "Social Security", owner: "me" as const, amount: 24_000,
      startYear: 2031, currencyMode: "todaysCurrency" as const, changeMode: "none" as const, isTaxable: true,
    };
    const plan = makePlan(
      { currentYear: 2026, currentAge: 62, retirementAge: 62, partnerAge: 62, maxAge: 90, filingStatus: "marriedFilingJointly", inflationRate: 0.025, expectedReturn: 0.055 },
      { accounts: [account("ira", "IRA", 300_000), brokerage(150_000, 150_000)], income: [benefit], expenses: spending(40_000) },
    );
    const convert = withMoves(plan, { conversion: { amount: 20_000, fromAge: 62, toAge: 64 } });
    expect(outcomeOf(plan).rateOnRest).toBe(0);
    expect(Math.abs(gainOf(outcomeOf(convert), outcomeOf(plan)))).toBeLessThan(500);
    expect(taxMoves(plan).some((move) => move.id === "conversion")).toBe(false);
  });

  it("takes what was paid into a Roth before a 401(k) that costs a penalty", () => {
    const early = { currentAge: 52, retirementAge: 52, maxAge: 52 };
    const accounts = [account("401k", "401k", 500_000), { ...account("roth", "RothIRA", 300_000), costBasis: 300_000 }];
    const [year] = runProjection(makePlan(early, { accounts, expenses: spending(50_000) }));
    expect(year.withdrawalsBy.taxFree).toBeCloseTo(50_000, 6);
    expect(year.taxes).toBe(0);
  });

  it("taxes growth in a Roth before 59½, and takes it last", () => {
    const early = { currentAge: 52, retirementAge: 52, maxAge: 52 };
    const roth = { ...account("roth", "RothIRA", 300_000), costBasis: 20_000 };
    const [both] = runProjection(makePlan(early, { accounts: [account("401k", "401k", 500_000), roth], expenses: spending(50_000) }));
    expect(both.withdrawalsBy.taxFree).toBeCloseTo(20_000, 6);
    expect(both.withdrawalsBy.deferred).toBeGreaterThan(30_000);
    // 16,600 of growth is under the deduction, so only the penalty is due.
    const [only] = runProjection(makePlan(early, { accounts: [roth], expenses: spending(20_000 + 9000) }));
    expect(only.withdrawals).toBeCloseTo(30_000, 6);
    expect(only.taxParts.penalty).toBeCloseTo(1000, 6);
  });

  it("frees converted money after five years", () => {
    const plan = makePlan(
      { currentAge: 50, retirementAge: 50, maxAge: 55, conversion: { amount: 40_000, fromAge: 50, toAge: 50 } },
      { accounts: [account("401k", "401k", 40_000), { ...account("roth", "RothIRA", 0), costBasis: 0 }, account("cash", "CashBalance", 5 * 20_000 + 2552)], expenses: spending(20_000) },
    );
    const years = runProjection(plan);
    expect(years[4].withdrawalsBy.taxFree).toBeCloseTo(0, 6);
    expect(years[5].withdrawalsBy.taxFree).toBeGreaterThan(19_000);
    expect(years[5].taxes).toBe(0);
  });

  it("counts the extra deduction from 65 through 2028, less above an income", () => {
    const at66 = (currentYear: number) => {
      const plan = makePlan(
        { currentYear, currentAge: 66, partnerAge: 66, maxAge: 66, filingStatus: "marriedFilingJointly" },
        { accounts: [{ ...account("ira", "IRA", 2_000_000), rmdType: "none" }], expenses: spending(100_000 - 5656) },
      );
      return runProjection(plan)[0];
    };
    expect(at66(2027).withdrawals).toBeCloseTo(100_000, 2);
    expect(at66(2027).taxes).toBeCloseTo(5656, 2);
    expect(at66(2029).taxes).toBeGreaterThan(7000);
    // 6% of the 50,000 above the line is 3,000 less for each person.
    expect(seniorDeduction("marriedFilingJointly", 2, 200_000, 2028)).toBe(6000);
    expect(seniorDeduction("single", 1, 175_000, 2028)).toBe(0);
    expect(seniorDeduction("single", 1, 75_000, 2028)).toBe(6000);
  });

  it("raises the price of cover with age", () => {
    const plan = makePlan({ currentAge: 60, retirementAge: 60, maxAge: 64, health: { premium: 10_000 } }, { accounts: [account("cash", "CashBalance", 1_000_000)] });
    const years = runProjection(plan);
    expect(years[0].health.premium).toBeCloseTo(10_000, 6);
    expect(years[4].health.premium).toBeCloseTo(10_000 * (3 / 2.714), 6);
    expect(agePrice(60, 40, RULES_2027)).toBeCloseTo(2.1236, 4);
  });

  it("puts exactly the top amount in the top Medicare tier", () => {
    expect(medicarePremium(500_000, "single", RULES_2027, 1)).toBeCloseTo((209.4 + 502.4 + 96.4) * 12, 6);
    expect(medicarePremium(499_999, "single", RULES_2027, 1)).toBeCloseTo((209.4 + 460.6 + 88.3) * 12, 6);
  });

  const benefit = (amount: number, startYear: number) => ({
    id: "ss", incomeType: "socialSecurity" as const, name: "Social Security", owner: "me" as const, amount,
    startYear, currencyMode: "todaysCurrency" as const, changeMode: "none" as const, isTaxable: true,
  });

  it("gives a move no credit for growth on money that would sit in cash", () => {
    const plan = makePlan(
      { currentYear: 2026, currentAge: 62, retirementAge: 62, partnerAge: 62, maxAge: 90, filingStatus: "marriedFilingJointly", inflationRate: 0.025, expectedReturn: 0.055 },
      { accounts: [account("ira", "IRA", 2_500_000), brokerage(600_000, 420_000)], income: [benefit(40_000, 2031)], expenses: spending(90_000) },
    );
    // The reviewer's figures for this case tax only the 401(k), as if the brokerage account goes to heirs.
    const inherited = (amount: number, fromAge: number, toAge: number) =>
      inheritedGainOf(outcomeOf(withMoves(plan, { conversion: { amount, fromAge, toAge } })), outcomeOf(plan));
    expect(inherited(400_000, 62, 64)).toBeLessThan(0);
    expect(inherited(200_000, 62, 64)).toBeCloseTo(108_249, -4);
    const [move] = taxMoves(plan);
    expect(move.moves.conversion?.amount).not.toBe(400_000);
    expect(move.gain).toBeLessThan(250_000);
  });

  it("suggests the same moves whether leftover money is invested or stays in cash, and each is a gain when it is invested", () => {
    // Worked out here without the advice module: savings at the end, less the tax on a tenth of the 401(k) and of
    // the brokerage growth, ten times over, on top of Social Security.
    const growth = 1.025 ** 31; // From the rules of 2027 to the last year, 2058.
    const left = (plan: PlanData) => {
      const last = runProjection({ ...plan, settings: { ...plan.settings, surplus: "brokerage" } }).at(-1)!;
      const taxOn = (drawn: number, gains: number) => taxBill({
        year: last.year, filingStatus: "marriedFilingJointly", wages: [], ordinary: drawn, gains, socialSecurity: last.socialSecurity, over65: 2, stateRate: 0,
      }, RULES_2027, growth).total;
      return last.savings - 10 * (taxOn(last.accounts.ira / 10, last.unrealizedGains / 10) - taxOn(0, 0));
    };
    for (const [balance, taxed, bills] of [[400_000, 200_000, 45_000], [1_200_000, 300_000, 70_000], [2_500_000, 600_000, 90_000], [3_000_000, 100_000, 60_000]]) {
      const plan = makePlan(
        { currentAge: 62, retirementAge: 62, maxAge: 90, inflationRate: 0.025, expectedReturn: 0.055, filingStatus: "marriedFilingJointly" },
        { accounts: [account("ira", "IRA", balance), brokerage(taxed, taxed * 0.7)], income: [benefit(35_000, 2035)], expenses: spending(bills) },
      );
      const cash = taxMoves(plan);
      expect(cash).toEqual(taxMoves({ ...plan, settings: { ...plan.settings, surplus: "brokerage" } }));
      for (const move of cash) {
        expect((left(withMoves(plan, move.moves)) - left(plan)) / 1.025 ** 28, move.title).toBeCloseTo(move.gain, 0);
        expect(move.gain).toBeGreaterThan(0);
      }
    }
  });

  it("taxes brokerage growth that is left like the 401(k), before and after a move", () => {
    // 1,000,000 of growth, 100,000 a year on top of 18,700 of deduction for one person of 65 or older:
    // 81,300 taxable, of which the part over the 0% limit costs 15%. A gain of nothing owes nothing.
    const holding = (cost: number) => makePlan({ maxAge: 65 }, { accounts: [brokerage(1_200_000, cost)] });
    const owed = (cost: number) => taxStillOwed(holding(cost), runProjection(holding(cost)).at(-1)!);
    expect(owed(1_200_000)).toEqual({ deferred: 0, gains: 0 });
    expect(owed(200_000).gains).toBeCloseTo(10 * 0.15 * (100_000 - 18_700 - RULES_2027.gains.single[0]), 4);
    expect(outcomeOf(holding(200_000)).inherited).toBe(1_200_000);

    // The couple from the review: 161,256 more if the brokerage account is never taxed, 34,598 less if it is.
    const couple = makePlan(
      { currentYear: 2027, currentAge: 58, retirementAge: 58, maxAge: 85, filingStatus: "marriedFilingJointly", inflationRate: 0.03, expectedReturn: 0.055 },
      { accounts: [account("ira", "IRA", 2_500_000), brokerage(2_000_000, 400_000)], expenses: spending(150_000) },
    );
    const large = tryMixes(couple)!.trials.find((trial) => trial.amount === 100_000)!;
    expect(large.inheritedGain).toBeCloseTo(161_256, -1);
    expect(large.gain).toBeCloseTo(-34_598, -1);
    expect(taxMoves(couple).find((move) => move.id === "mix")?.moves.drawMix?.amount).toBe(50_000);
  });

  it("suggests no amount that turns into a loss when the brokerage account goes to heirs", () => {
    expect(bestTrial([{ amount: 1, gain: 90_000, inheritedGain: -1 }, { amount: 2, gain: 50_000, inheritedGain: 60_000 }])?.amount).toBe(2);
    expect(bestTrial([{ amount: 1, gain: 90_000, inheritedGain: -1 }])).toBeUndefined();
  });

  it("suggests no move that is a loss for heirs, early gains included", () => {
    let kept = 0;
    let dropped = 0;
    for (const stateTaxRate of [0, 0.05, 0.09]) {
      for (const cost of [100_000, 300_000]) {
        const plan = makePlan(
          { currentAge: 58, retirementAge: 58, maxAge: 85, inflationRate: 0.025, expectedReturn: 0.055, stateTaxRate },
          { accounts: [account("ira", "IRA", 600_000), brokerage(900_000, cost)], income: [benefit(25_000, 2039)], expenses: spending(45_000) },
        );
        const span = harvestSpan(plan)!;
        const [before, early] = [outcomeOf(plan), outcomeOf(withMoves(plan, { harvest: span }))];
        if (gainOf(early, before) >= WORTH_IT && inheritedGainOf(early, before) < 0) dropped += 1;
        for (const move of taxMoves(plan)) {
          expect(inheritedGainOf(outcomeOf(withMoves(plan, move.moves)), before), move.title).toBeGreaterThanOrEqual(0);
          kept += 1;
        }
      }
    }
    expect(kept).toBeGreaterThan(0);
    expect(dropped).toBeGreaterThan(0);
  });

  it("takes what was paid into a Roth first, also when every account pays at once", () => {
    const early = { currentAge: 58, retirementAge: 58, maxAge: 58, withdrawalStrategy: "proportional" } as const;
    const roth = { ...account("roth", "RothIRA", 300_000), costBasis: 150_000 };
    const [year] = runProjection(makePlan(early, { accounts: [roth], expenses: spending(50_000) }));
    expect(year.withdrawals).toBeCloseTo(50_000, 6);
    expect(year.taxes).toBe(0);
    const [both] = runProjection(makePlan(early, { accounts: [roth, brokerage(300_000, 300_000)], expenses: spending(50_000) }));
    expect(both.withdrawalsBy.taxFree).toBeCloseTo(25_000, 6);
    expect(both.withdrawalsBy.taxable).toBeCloseTo(25_000, 6);
  });

  it("asks only the penalty for converted money that is taken too soon", () => {
    // 12,889.50 of tax on the conversion and 30,000 of bills need 42,889.50, which is 90% of 47,655.
    const plan = makePlan(
      { currentAge: 55, retirementAge: 55, maxAge: 55, conversion: { amount: 100_000, fromAge: 55, toAge: 55 } },
      { accounts: [account("401k", "401k", 100_000), { ...account("roth", "RothIRA", 0), costBasis: 0 }], expenses: spending(30_000) },
    );
    const [year] = runProjection(plan);
    expect(year.withdrawals).toBeCloseTo(47_655, 0);
    expect(year.taxParts.penalty).toBeCloseTo(4765.5, 0);
  });
});
