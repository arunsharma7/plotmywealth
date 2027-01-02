import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StartView } from "../../features/start/StartView";
import { planFromAnswers, type FirstAnswers } from "../firstPlan";
import { runProjection } from "../projection";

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
    onAnswers: nothing, onDone: nothing, onFile: nothing, onHome: nothing, onLeave: null, onSignIn: null,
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

describe("housing in the five sentences", () => {
  it("keeps the exact legacy plan when housing is missing or rent", () => {
    for (const housing of [undefined, "rent"] as const) {
      const plan = planFromAnswers({ ...base, housing }, 2027);
      expect(plan.realAssets).toEqual([]);
      expect(plan.liabilities).toEqual([]);
      expect(plan.expenses).toHaveLength(1);
      expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
      expect(plan.settings.retirementSpending).toBe(base.monthlySpending * 12);
    }
    const missing = planFromAnswers(base, 2027);
    const rent = planFromAnswers({ ...base, housing: "rent", homeValue: 900_000, mortgageBalance: 300_000, mortgagePayment: 2_000 }, 2027);
    expect(rent).toEqual({ ...missing, settings: { ...missing.settings, name: rent.settings.name } });
  });

  it("creates a home and linked loan for a mortgage and keeps living from double-counting it", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: 550_000, mortgageBalance: 280_000, mortgagePayment: 2_000,
    }, 2027);
    expect(plan.realAssets).toEqual([{
      id: "home", assetType: "house", name: "Home", purchaseYear: 2027, purchasePrice: 550_000,
      currentValue: 550_000, growthRate: 0.03, saleCostPercent: 6,
    }]);
    expect(plan.liabilities).toEqual([{
      id: "mortgage", name: "Home loan", liabilityType: "mortgage", currentBalance: 280_000,
      interestRate: 0.06, monthlyPayment: 2_000, linkedAssetId: "home", isPaidOff: false,
      interestIsTaxDeductible: true,
    }]);
    expect(plan.expenses[0]).toMatchObject({ id: "living", name: "Everyday living", amount: (6_500 - 2_000) * 12 });
    expect(plan.settings.retirementSpending).toBe((6_500 - 2_000) * 12);
  });

  it("clamps mortgage payment above monthly spending at zero living", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: 550_000, mortgageBalance: 280_000, mortgagePayment: 9_000,
    }, 2027);
    expect(plan.expenses[0].amount).toBe(0);
    expect(plan.settings.retirementSpending).toBe(0);
  });

  it("pays the first-plan mortgage off automatically in the projection", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: 550_000, mortgageBalance: 280_000, mortgagePayment: 2_000,
    }, 2027);
    const years = runProjection(plan);
    const paidOff = years.find((year) => year.totalLiabilities === 0);
    expect(paidOff).toBeDefined();
    expect(paidOff!.year).toBeGreaterThan(2027);
    expect(paidOff!.year).toBeLessThanOrEqual(2027 + 30);
  });

  it("omits the loan when mortgage balance is zero and never subtracts a payment without a balance", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: 550_000, mortgageBalance: 0, mortgagePayment: 2_000,
    }, 2027);
    expect(plan.realAssets).toHaveLength(1);
    expect(plan.liabilities).toEqual([]);
    expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
    expect(plan.settings.retirementSpending).toBe(base.monthlySpending * 12);
  });

  it("clamps negative mortgage inputs to zero safely", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: -100, mortgageBalance: -1_000, mortgagePayment: -500,
    }, 2027);
    expect(plan.realAssets).toEqual([]);
    expect(plan.liabilities).toEqual([]);
    expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
  });

  it("creates a paid-off home with no liability when owned", () => {
    const plan = planFromAnswers({
      ...base, housing: "owned", homeValue: 550_000, mortgageBalance: 280_000, mortgagePayment: 2_000,
    }, 2027);
    expect(plan.realAssets).toEqual([{
      id: "home", assetType: "house", name: "Home", purchaseYear: 2027, purchasePrice: 550_000,
      currentValue: 550_000, growthRate: 0.03, saleCostPercent: 6,
    }]);
    expect(plan.liabilities).toEqual([]);
    expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
    expect(plan.settings.retirementSpending).toBe(base.monthlySpending * 12);
  });

  it("keeps an unlinked loan when a mortgage has no home value", () => {
    for (const homeValue of [undefined, 0] as const) {
      const plan = planFromAnswers({
        ...base, housing: "mortgage", homeValue, mortgageBalance: 120_000, mortgagePayment: 900,
      }, 2027);
      expect(plan.realAssets).toEqual([]);
      expect(plan.liabilities).toHaveLength(1);
      expect(plan.liabilities[0]).toMatchObject({ id: "mortgage", currentBalance: 120_000, monthlyPayment: 900 });
      expect(plan.liabilities[0]).not.toHaveProperty("linkedAssetId");
      expect(plan.expenses[0].amount).toBe((base.monthlySpending - 900) * 12);
    }
  });

  it("never subtracts a zero mortgage payment from living costs", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: 550_000, mortgageBalance: 280_000, mortgagePayment: 0,
    }, 2027);
    expect(plan.liabilities).toHaveLength(1);
    expect(plan.liabilities[0].monthlyPayment).toBe(0);
    expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
    expect(plan.settings.retirementSpending).toBe(base.monthlySpending * 12);
  });

  it("treats non-finite mortgage inputs as zero", () => {
    const plan = planFromAnswers({
      ...base, housing: "mortgage", homeValue: Number.NaN, mortgageBalance: Number.POSITIVE_INFINITY, mortgagePayment: Number.NaN,
    }, 2027);
    expect(plan.realAssets).toEqual([]);
    expect(plan.liabilities).toEqual([]);
    expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
    expect(plan.settings.retirementSpending).toBe(base.monthlySpending * 12);
  });

  it("skips the home when owned with zero or missing value", () => {
    for (const homeValue of [undefined, 0, -50_000]) {
      const plan = planFromAnswers({ ...base, housing: "owned", homeValue }, 2027);
      expect(plan.realAssets).toEqual([]);
      expect(plan.liabilities).toEqual([]);
      expect(plan.expenses[0].amount).toBe(base.monthlySpending * 12);
    }
  });
});

describe("StartView housing sentence", () => {
  const nothing = () => undefined;
  const render = (answers: FirstAnswers) => renderToStaticMarkup(createElement(StartView, {
    replaces: null, planName: "My first plan", signedIn: false, answers,
    onAnswers: nothing, onDone: nothing, onFile: nothing, onHome: nothing, onLeave: null, onSignIn: null,
  }));

  it("renders the housing dropdown on rent by default with no extra fields", () => {
    const markup = render(base);
    expect(markup).toContain('aria-label="Housing"');
    expect(markup).toContain('<option value="rent" selected="">rent.</option>');
    expect(markup).toContain("have a home loan.");
    expect(markup).toContain("own our home paid off.");
    expect(markup).not.toContain("own my home paid off.");
    expect(markup).not.toContain("pmw-sub-ledger");
    expect(markup).not.toContain("Loan payment");
    expect(markup).not.toContain("Home value today");
  });

  it("shows the mortgage sub-ledger fields and quiet payoff line when selected", () => {
    const markup = render({
      ...base, housing: "mortgage", mortgagePayment: 2_000, mortgageBalance: 280_000, homeValue: 550_000,
    });
    expect(markup).toContain('<option value="mortgage" selected="">have a home loan.</option>');
    expect(markup).toContain('role="group" aria-label="Home loan details"');
    expect(markup).toContain("pmw-sub-row");
    expect(markup).toContain(`Loan payment<small>Part of the $${base.monthlySpending.toLocaleString("en-US")}</small>`);
    expect(markup).toContain("/ mo");
    expect(markup).toContain("Balance left");
    expect(markup).toContain("Home value today");
    expect(markup).toContain('aria-label="Monthly home loan payment"');
    expect(markup).toContain('aria-label="Home loan balance left"');
    expect(markup).toContain('aria-label="Home value today"');
    expect(markup).toMatch(/Paid off at age \d+ \(\d{4}\) · at an assumed 6% rate, editable later/);
    expect(markup).not.toContain("is for the loan,");
    expect(markup).not.toContain("Worth about");
  });

  it("shows the owned home value in a sub-ledger and never a loan field when selected", () => {
    const markup = render({ ...base, housing: "owned", homeValue: 550_000 });
    expect(markup).toContain('<option value="owned" selected="">own our home paid off.</option>');
    expect(markup).toContain('role="group" aria-label="Home details"');
    expect(markup).toContain("Home value today");
    expect(markup).toContain('aria-label="Home value today"');
    expect(markup).not.toContain('aria-label="Monthly home loan payment"');
    expect(markup).not.toContain("Loan payment");
    expect(markup).not.toContain("Balance left");
    expect(markup).not.toContain("Worth about");
  });

  it("says the payment does not cover interest, without the assumed-rate note, when it is too small", () => {
    // $1,000 a month is below the $1,400 a month of interest on $280,000 at 6%.
    const markup = render({
      ...base, housing: "mortgage", mortgagePayment: 1_000, mortgageBalance: 280_000, homeValue: 550_000,
    });
    expect(markup).toContain("Payment doesn&#x27;t cover interest");
    expect(markup).not.toContain("assumed 6% rate");
  });

  it("says no monthly payment, without the assumed-rate note, when the payment is zero", () => {
    const markup = render({
      ...base, housing: "mortgage", mortgagePayment: 0, mortgageBalance: 280_000, homeValue: 550_000,
    });
    expect(markup).toContain("No monthly payment");
    expect(markup).not.toContain("assumed 6% rate");
  });

  it("shows no payoff note when the loan balance is zero, so the last row stands clean", () => {
    const markup = render({
      ...base, housing: "mortgage", mortgagePayment: 2_000, mortgageBalance: 0, homeValue: 550_000,
    });
    expect(markup.match(/pmw-sub-row/g)).toHaveLength(3);
    expect(markup).not.toContain("pmw-sentence-note");
    expect(markup).not.toContain("Paid off at age");
  });

  it("shows exactly one clean sub-ledger row for an owned home, with no payoff note", () => {
    const markup = render({ ...base, housing: "owned", homeValue: 550_000 });
    expect(markup.match(/pmw-sub-row/g)).toHaveLength(1);
    expect(markup).not.toContain("pmw-sentence-note");
  });

  it("says own my home paid off when planning alone", () => {
    const markup = render({ ...base, partnerAge: undefined, housing: "owned", homeValue: 400_000 });
    expect(markup).toContain("own my home paid off.");
    expect(markup).not.toContain("own our home paid off.");
  });
});

describe("StartView footer links and answer card", () => {
  const nothing = () => undefined;
  const render = (answers: FirstAnswers) => renderToStaticMarkup(createElement(StartView, {
    replaces: null, planName: "My first plan", signedIn: false, answers,
    onAnswers: nothing, onDone: nothing, onFile: nothing, onHome: nothing, onLeave: null, onSignIn: null,
  }));

  it("puts See the full answer between the two entry links and keeps it in the answer card", () => {
    const markup = render(base);
    const entryLinks = markup.match(/<div class="pmw-entry-links">[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(entryLinks).toContain("I&#x27;m planning on my own");
    expect(entryLinks).toContain('<button type="button" class="pmw-link pmw-link-strong">See the full answer</button>');
    expect(entryLinks).toContain("Start from a plan file");
    expect(entryLinks.indexOf("I&#x27;m planning on my own")).toBeLessThan(entryLinks.indexOf("See the full answer"));
    expect(entryLinks.indexOf("See the full answer")).toBeLessThan(entryLinks.indexOf("Start from a plan file"));
    expect(entryLinks).not.toContain("Break down by account");

    const answerCard = markup.match(/<section class="pmw-start-answer"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(answerCard).toContain(">See the full answer</button>");
    expect(answerCard).not.toContain("pmw-link-strong");

    const sentenceFour = markup.match(/<p>We&#x27;ve saved[\s\S]*?<\/p>/)?.[0] ?? "";
    expect(sentenceFour).toContain('<span class="pmw-sentence-action">');
    expect(sentenceFour).toContain("Break down by account");
  });

  it("never offers two totals instead when Roth savings would be relabelled by collapsing", () => {
    const markup = render({ ...base, buckets: { "401k": 140_000, roth: 30_000, brokerage: 40_000 } });
    const sentenceFour = markup.match(/<p>We&#x27;ve saved[\s\S]*?<\/p>/)?.[0] ?? "";
    expect(sentenceFour).toContain("Roth accounts");
    expect(sentenceFour).not.toContain("pmw-sentence-action");
    expect(sentenceFour).not.toContain("Use two totals instead");
    expect(markup).not.toContain("Use two totals instead");
  });
});
