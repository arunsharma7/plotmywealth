import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StartView } from "../../features/start/StartView";
import { planFromAnswers, type FirstAnswers } from "../firstPlan";

const base: FirstAnswers = {
  age: 40, partnerAge: 38, yearlyPay: 140_000, monthlySpending: 6_500, savings: 180_000, savingsKind: "401k", retirementAge: 64,
};

describe("a first plan with savings broken down by account", () => {
  it("turns a two-bucket split into two distinct accounts and drops the accounts guess", () => {
    const plan = planFromAnswers({ ...base, buckets: { "401k": 140_000, brokerage: 40_000 } }, 2027);
    expect(plan.accounts).toHaveLength(2);
    expect(plan.accounts.map((account) => account.id)).toEqual(["savings-401k", "savings-brokerage"]);
    expect(plan.accounts.map((account) => account.accountType)).toEqual(["401k", "AfterTax"]);
    expect(plan.accounts.map((account) => account.startingBalance)).toEqual([140_000, 40_000]);
    expect(plan.settings.guesses).not.toContain("accounts");
    expect(plan.settings.guesses).toEqual(["socialSecurity", "returns", "spending"]);
  });

  it("creates all four account kinds in order with their balances and tax flags", () => {
    const plan = planFromAnswers({
      ...base,
      buckets: { cash: 25_000, roth: 30_000, brokerage: 50_000, "401k": 275_000 },
    }, 2027);
    expect(plan.accounts.map((account) => account.id)).toEqual([
      "savings-401k", "savings-roth", "savings-brokerage", "savings-cash",
    ]);
    expect(plan.accounts.map((account) => account.accountType)).toEqual(["401k", "RothIRA", "AfterTax", "CashBalance"]);
    expect(plan.accounts.map((account) => account.startingBalance)).toEqual([275_000, 30_000, 50_000, 25_000]);
    expect(plan.accounts.map((account) => account.accountName)).toEqual(["401(k) and IRA", "Roth", "Brokerage", "Cash"]);

    const [traditional, roth, brokerage, cash] = plan.accounts;
    expect(traditional).toMatchObject({
      isRoth: false, rmdType: "own", allowWithdrawals: "afterQualifiedAge", earlyWithdrawalPenaltyEnabled: true,
      allowRothConversion: true, qualifiedWithdrawalAge: 59.5, earlyWithdrawalPenaltyRate: 10,
    });
    expect(roth).toMatchObject({
      isRoth: true, rmdType: "none", allowWithdrawals: "always", earlyWithdrawalPenaltyEnabled: false,
      allowRothConversion: false,
    });
    expect(brokerage).toMatchObject({
      isRoth: false, rmdType: "none", allowWithdrawals: "always", earlyWithdrawalPenaltyEnabled: false,
      allowRothConversion: false,
    });
    expect(cash).toMatchObject({
      isRoth: false, rmdType: "none", allowWithdrawals: "always", earlyWithdrawalPenaltyEnabled: false,
      allowRothConversion: false,
    });
    expect(plan.accounts.every((account) => account.costBasis === account.startingBalance)).toBe(true);
    expect(plan.settings.guesses).not.toContain("accounts");
  });

  it("omits zero-balance buckets", () => {
    const plan = planFromAnswers({ ...base, buckets: { "401k": 100_000, roth: 0, cash: 0 } }, 2027);
    expect(plan.accounts.map((account) => account.id)).toEqual(["savings-401k"]);
    // One account is still a guess about the split.
    expect(plan.settings.guesses).toContain("accounts");
  });

  it("keeps one zero-dollar brokerage account when every bucket is zero or missing", () => {
    const zero = planFromAnswers({ ...base, buckets: { "401k": 0, roth: 0, brokerage: 0, cash: 0 } }, 2027);
    expect(zero.accounts).toHaveLength(1);
    expect(zero.accounts[0]).toMatchObject({
      id: "savings-brokerage", accountType: "AfterTax", startingBalance: 0,
    });
    expect(zero.settings.guesses).toContain("accounts");

    const empty = planFromAnswers({ ...base, buckets: {} }, 2027);
    expect(empty.accounts).toHaveLength(1);
    expect(empty.accounts[0]).toMatchObject({ id: "savings-brokerage", startingBalance: 0 });
  });

  it("clamps negative bucket values to zero safely", () => {
    const mixed = planFromAnswers({ ...base, buckets: { "401k": -50_000, roth: -1, brokerage: 40_000, cash: -10 } }, 2027);
    expect(mixed.accounts.map((account) => account.id)).toEqual(["savings-brokerage"]);
    expect(mixed.accounts[0].startingBalance).toBe(40_000);

    const allNegative = planFromAnswers({ ...base, buckets: { "401k": -100, cash: -5 } }, 2027);
    expect(allNegative.accounts).toHaveLength(1);
    expect(allNegative.accounts[0]).toMatchObject({ id: "savings-brokerage", startingBalance: 0 });
  });

  it("gives buckets precedence over legacy savings and savingsKind", () => {
    const plan = planFromAnswers({
      ...base, savings: 999_000, savingsKind: "cash",
      buckets: { "401k": 100_000, roth: 50_000 },
    }, 2027);
    expect(plan.accounts.map((account) => account.id)).toEqual(["savings-401k", "savings-roth"]);
    expect(plan.accounts.map((account) => account.startingBalance)).toEqual([100_000, 50_000]);
    expect(plan.accounts.map((account) => account.accountType)).toEqual(["401k", "RothIRA"]);
  });

  it("keeps the single-account behavior for legacy answers without buckets", () => {
    const plan = planFromAnswers({ ...base, savings: 180_000, savingsKind: "401k" }, 2027);
    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      id: "savings", accountType: "401k", accountName: "401(k) and IRA", startingBalance: 180_000, isRoth: false,
      rmdType: "own", allowWithdrawals: "afterQualifiedAge",
    });
    expect(plan.settings.guesses).toEqual(["socialSecurity", "returns", "spending", "accounts"]);
    expect(planFromAnswers({ ...base, savings: 0, savingsKind: "cash" }, 2027).accounts[0]).toMatchObject({
      id: "savings", accountType: "CashBalance", startingBalance: 0,
    });
  });
});

describe("StartView savings breakdown", () => {
  const nothing = () => undefined;
  const render = (answers: FirstAnswers) => renderToStaticMarkup(createElement(StartView, {
    replaces: null, planName: "My first plan", signedIn: false, answers,
    onAnswers: nothing, onDone: nothing, onFile: nothing, onLeave: null, onSignIn: null,
  }));

  it("opens legacy Roth savings on the four-account view, intact and never folded into brokerage", () => {
    const markup = render({ ...base, savings: 50_000, savingsKind: "roth" });
    expect(markup).toContain('aria-label="Saved in Roth accounts"');
    expect(markup).toContain('value="50,000"');
    expect(markup).toContain("in Roth accounts");
    expect(markup).not.toContain("in cash and brokerage.");
    expect(markup).not.toContain("Use two totals instead");
  });

  it("opens legacy cash savings on the four-account view, intact and never folded into brokerage", () => {
    const markup = render({ ...base, savings: 25_000, savingsKind: "cash" });
    expect(markup).toContain('aria-label="Saved in cash"');
    expect(markup).toContain('value="25,000"');
    expect(markup).toContain("in cash.");
    expect(markup).not.toContain("in cash and brokerage.");
    expect(markup).not.toContain("Use two totals instead");
  });

  it("opens buckets with Roth or cash expanded and hides the collapse link", () => {
    const roth = render({ ...base, buckets: { "401k": 100_000, roth: 20_000 } });
    expect(roth).toContain('aria-label="Saved in Roth accounts"');
    expect(roth).not.toContain("Use two totals instead");

    const cash = render({ ...base, buckets: { "401k": 100_000, cash: 20_000 } });
    expect(cash).toContain('aria-label="Saved in cash"');
    expect(cash).not.toContain("Use two totals instead");
  });

  it("keeps the two-total view collapsed with an aria-expanded toggle when Roth and cash are zero", () => {
    const collapsed = render({ ...base, buckets: { "401k": 140_000, brokerage: 40_000 } });
    expect(collapsed).toContain("in cash and brokerage.");
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain("Break down by account");
    expect(collapsed).not.toContain("Use two totals instead");
  });
});
