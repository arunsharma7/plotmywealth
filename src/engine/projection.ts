import type {
  CashFlowPriority,
  DefinedContributionAccount,
  Expense,
  IncomeSource,
  PlanData,
  YearlySnapshot,
} from "../types";
import { agePrice, coverNeeds, creditLimit, healthCoverStartAge, medicarePremium, premiumCredit } from "./health";
import { loansOn, saleOf } from "./homeSale";
import { BAD_START, HISTORICAL_RETURNS, inPlanTerms } from "./marketHistory";
import { isAbroad, planAt } from "./life";
import { eventYear, partnerRetirementYear, preparePlan, takesConversions } from "./prepare";
import { calcRMD } from "./rmd";
import { ruleGrowth, rulesFor } from "./rules";
import { seniorDeduction, standardDeduction, taxBill, type TaxBill } from "./tax";
import { payableShare } from "./trustFund";

export const BOND_RETURN = 0.04;
/** Below this, a gap is rounding and not a shortfall. */
const SHORTFALL_TOLERANCE = 0.5;
/** Flexible spending is cut by TRIM in retirement years that start this far below the expected savings. */
export const TRIM_BELOW = 0.8;
export const TRIM = 0.2;
/** When extras follow savings, they never grow past this many times what was planned. */
export const MAX_EXTRAS = 1.5;

export function inflationAdjust(amount: number, year: number, baseYear: number, inflationRate: number): number {
  return amount * Math.pow(1 + inflationRate, year - baseYear);
}

function isActiveInYear(startYear: number, endYear: number | undefined, year: number): boolean {
  return year >= startYear && (endYear === undefined || year <= endYear);
}

function amountInYear(
  item: Pick<IncomeSource | Expense, "amount" | "startYear" | "endYear" | "changeMode" | "changeRate" | "currencyMode">,
  year: number,
  currentYear: number,
  inflationRate: number,
): number {
  if (!isActiveInYear(item.startYear, item.endYear, year)) return 0;
  let amount = item.amount;
  if (item.changeMode === "fixedGrowth" && item.changeRate !== undefined) {
    amount *= Math.pow(1 + item.changeRate, year - item.startYear);
  }
  return item.currencyMode === "todaysCurrency"
    ? inflationAdjust(amount, year, currentYear, inflationRate)
    : amount;
}

export function calculateExpenseTotal(
  expenses: Expense[],
  year: number,
  currentYear: number,
  inflationRate: number,
): number {
  return expenses.reduce((sum, item) => sum + amountInYear(item, year, currentYear, inflationRate), 0);
}

/** Money in tax-deferred accounts goes in before tax and is taxed as income when it comes out. */
export function isTaxDeferred(account: DefinedContributionAccount): boolean {
  return !account.isRoth
    && (account.accountType === "401k" || account.accountType === "IRA" || account.accountType === "RRSP");
}

/** A brokerage account: only the growth is taxed, and only when it is sold. */
export function isTaxableAccount(account: DefinedContributionAccount): boolean {
  return account.accountType === "AfterTax" && !account.isRoth;
}

/** A Roth IRA or Roth 401(k). What was paid in can come out at any age: https://www.law.cornell.edu/cfr/text/26/1.408A-6 (read 2026-12-26) */
export function isRothSavings(account: DefinedContributionAccount): boolean {
  return account.accountType === "RothIRA" || (account.isRoth && (account.accountType === "401k" || account.accountType === "IRA"));
}

export type MoneyKind = "cash" | "taxable" | "deferred" | "taxFree";

export function moneyKind(account: DefinedContributionAccount): MoneyKind {
  if (account.accountType === "CashBalance") return "cash";
  if (isTaxDeferred(account)) return "deferred";
  if (isTaxableAccount(account)) return "taxable";
  return "taxFree";
}

interface YearIncome {
  /** Everything except Social Security. Percentage savings rules are based on this. */
  earnings: number;
  taxableEarnings: number;
  /** Taxable pay of each person. Payroll tax has a limit for each of them. */
  wages: [me: number, partner: number];
  socialSecurity: number;
  /** Social Security that the tax worksheet applies to. */
  taxedSocialSecurity: number;
}

/**
 * Social Security comes from income sources of that type. Without one, the amount in the plan
 * settings starts at the chosen age. Benefits rise with inflation, like the yearly COLA:
 * https://www.ssa.gov/news/en/cola/index.html
 */
function calculateIncome(plan: PlanData, year: number, age: number): YearIncome {
  const { settings } = plan;
  const result: YearIncome = { earnings: 0, taxableEarnings: 0, wages: [0, 0], socialSecurity: 0, taxedSocialSecurity: 0 };

  for (const source of plan.income) {
    const amount = amountInYear(source, year, settings.currentYear, settings.inflationRate);
    if (source.incomeType === "socialSecurity") {
      result.socialSecurity += amount;
      if (source.isTaxable) result.taxedSocialSecurity += amount;
    } else {
      result.earnings += amount;
      if (source.isTaxable) {
        result.taxableEarnings += amount;
        if (source.incomeType === "salary") result.wages[source.owner === "partner" ? 1 : 0] += amount;
      }
    }
  }

  const hasOwnSource = plan.income.some((source) => source.incomeType === "socialSecurity");
  if (!hasOwnSource && settings.socialSecurityAmount && age >= (settings.socialSecurityStartAge ?? 67)) {
    const amount = inflationAdjust(settings.socialSecurityAmount, year, settings.currentYear, settings.inflationRate);
    result.socialSecurity += amount;
    result.taxedSocialSecurity += amount;
  }
  if (settings.lowerSocialSecurity) {
    result.socialSecurity *= payableShare(year);
    result.taxedSocialSecurity *= payableShare(year);
  }
  return result;
}

export interface SimulationState {
  balances: Record<string, number>;
  /** What was paid for the investments in each brokerage account. Growth above it is a gain. */
  basis: Record<string, number>;
  assetValues: Record<string, number>;
  /** What each real asset cost: its purchase price, grown to the year it was bought for future purchases. */
  assetBasis: Record<string, number>;
  liabilityBalances: Record<string, number>;
  /** Leftover income that no savings rule placed. Earns nothing and is spent first. */
  unallocatedCash: number;
  /** Adjusted gross income of the years so far. Medicare premiums look two years back. */
  pastIncome: number[];
  /** What was put into each Roth. Until 59½ only this part comes out free of tax and penalty. */
  paidIn: Record<string, number>;
  /** What is left of each year's conversion. It counts as paid in after five years. */
  pastConversions: number[];
}

const total = (values: Record<string, number>): number => Object.values(values).reduce((a, b) => a + b, 0);

/** Copies the state, so that a year can be run again. */
function copyState(state: SimulationState): SimulationState {
  return {
    balances: { ...state.balances },
    basis: { ...state.basis },
    assetValues: { ...state.assetValues },
    assetBasis: { ...state.assetBasis },
    liabilityBalances: { ...state.liabilityBalances },
    unallocatedCash: state.unallocatedCash,
    pastIncome: [...state.pastIncome],
    paidIn: { ...state.paidIn },
    pastConversions: [...state.pastConversions],
  };
}

/** Sells what is due at the start of the year. The loans on it are paid from the price. */
function sellAssets(plan: PlanData, state: SimulationState, year: number, sellHouse: boolean): { proceeds: number; gains: number } {
  let proceeds = 0;
  let gains = 0;
  for (const asset of plan.realAssets) {
    const value = state.assetValues[asset.id];
    if (value <= 0 || !(asset.sellYear === year || (sellHouse && asset.assetType === "house"))) continue;
    const sale = saleOf(asset, value, plan.settings.filingStatus, state.assetBasis[asset.id]);
    proceeds += sale.price;
    gains += sale.taxableGain;
    state.assetValues[asset.id] = 0;
    state.assetBasis[asset.id] = 0;
    for (const loan of loansOn(asset, plan)) {
      proceeds -= state.liabilityBalances[loan.id];
      state.liabilityBalances[loan.id] = 0;
    }
  }
  return { proceeds, gains };
}

export function createSimulationState(plan: PlanData): SimulationState {
  const state: SimulationState = { balances: {}, basis: {}, assetValues: {}, assetBasis: {}, liabilityBalances: {}, unallocatedCash: 0, pastIncome: [], paidIn: {}, pastConversions: [] };
  for (const account of plan.accounts) {
    state.balances[account.id] = account.startingBalance;
    if (isTaxableAccount(account)) {
      state.basis[account.id] = Math.min(account.costBasis ?? account.startingBalance, account.startingBalance);
    }
  }
  for (const account of plan.accounts.filter(isRothSavings)) {
    state.paidIn[account.id] = Math.min(account.costBasis ?? account.startingBalance, account.startingBalance);
  }
  for (const asset of plan.realAssets) {
    if (asset.purchaseYear > plan.settings.currentYear) {
      // Bought later in the plan: nothing owned yet, and no cost paid yet.
      state.assetValues[asset.id] = 0;
      state.assetBasis[asset.id] = 0;
    } else {
      state.assetValues[asset.id] = asset.currentValue;
      state.assetBasis[asset.id] = asset.purchasePrice || asset.currentValue;
    }
  }
  for (const loan of plan.liabilities) state.liabilityBalances[loan.id] = loan.isPaidOff ? 0 : loan.currentBalance;
  return state;
}

/** Twelve monthly payments with interest, plus whatever is still owed in the payoff year. */
function payLoans(plan: PlanData, state: SimulationState, year: number): { payments: number; interest: number } {
  let payments = 0;
  let interest = 0;
  for (const loan of plan.liabilities) {
    let balance = state.liabilityBalances[loan.id] ?? 0;
    for (let month = 0; month < 12 && balance > 0; month++) {
      const monthInterest = balance * (loan.interestRate / 12);
      const payment = Math.min(balance + monthInterest, Math.max(0, loan.monthlyPayment));
      balance += monthInterest - payment;
      interest += monthInterest;
      payments += payment;
    }
    if (loan.payoffYear && year >= loan.payoffYear) {
      payments += balance;
      balance = 0;
    }
    state.liabilityBalances[loan.id] = balance;
  }
  return { payments, interest };
}

interface Contribution {
  account: DefinedContributionAccount;
  amount: number;
}

function plannedContributions(plan: PlanData, year: number, earnings: number): Contribution[] {
  const { currentYear, inflationRate } = plan.settings;
  const amountFor = (rule: CashFlowPriority): number => {
    if (rule.contributionType === "amountInTodaysCurrency") {
      return inflationAdjust(rule.contributionAmount, year, currentYear, inflationRate);
    }
    if (rule.contributionType === "amountInActualCurrency") return rule.contributionAmount;
    return earnings * (rule.contributionAmount / 100);
  };

  // Rules end when you retire. Saving for a partner who works on, or until they stop, ends with the later of the two.
  const lastOfYours = eventYear("retirement", plan.settings);
  const lastOfBoth = Math.max(lastOfYours, partnerRetirementYear(plan.settings));

  return plan.cashFlowPriorities
    .filter((rule) => rule.action === "saveToAccount" && isActiveInYear(rule.startYear, rule.endYear, year))
    .sort((a, b) => a.priority - b.priority)
    .flatMap((rule) => {
      const account = plan.accounts.find((item) => item.id === rule.targetAccountId);
      const ends = account?.owner === "partner" || rule.endEvent === "partnerRetirement" ? lastOfBoth : lastOfYours;
      return account && year < ends ? [{ account, amount: Math.max(0, amountFor(rule)) }] : [];
    });
}

/** Fills contributions in priority order until the budget is used up. */
function limitContributions(planned: Contribution[], budget: number): Contribution[] {
  let left = budget;
  return planned.map(({ account, amount }) => {
    const used = Math.min(amount, left);
    left -= used;
    return { account, amount: used };
  });
}

/**
 * Employer match on what the same person put into a 401(k): a percentage of the contribution,
 * counting contributions up to a share of salary, with a yearly dollar cap.
 */
function applyEmployerMatch(plan: PlanData, state: SimulationState, year: number, contributions: Contribution[]): number {
  const { currentYear, inflationRate } = plan.settings;
  const own = contributions
    .filter(({ account }) => account.accountType === "401k")
    .map(({ account, amount }) => ({ account, amount }));
  let total = 0;

  for (const salary of plan.income) {
    if (salary.incomeType !== "salary" || !salary.employerMatchPercent) continue;
    const pay = amountInYear(salary, year, currentYear, inflationRate);
    let matchable = pay * ((salary.employerMatchLimit ?? 100) / 100);
    let cap = salary.employerMatchCap === undefined
      ? Infinity
      : salary.currencyMode === "todaysCurrency"
        ? inflationAdjust(salary.employerMatchCap, year, currentYear, inflationRate)
        : salary.employerMatchCap;

    for (const item of own) {
      if (item.account.owner !== salary.owner) continue;
      const counted = Math.min(item.amount, matchable);
      const match = Math.min(counted * (salary.employerMatchPercent / 100), cap);
      item.amount -= counted;
      matchable -= counted;
      cap -= match;
      state.balances[item.account.id] += match;
      total += match;
    }
  }
  return total;
}

interface WithdrawalSource {
  account: DefinedContributionAccount;
  kind: MoneyKind;
  available: number;
  /** Share of each dollar taken that is a gain. */
  gainShare: number;
  /** Growth in a Roth before 59½, which is taxed as income and carries the penalty. */
  earlyGrowth?: boolean;
  /** What was paid into a Roth, before 59½. */
  paidIn?: boolean;
  /** Converted less than five years ago, before 59½. Its tax is paid, but the penalty is still due. */
  recent?: boolean;
}

/** Cash, then taxable, then tax-deferred, then tax-free. */
const KIND_ORDER: readonly MoneyKind[] = ["cash", "taxable", "deferred", "taxFree"];
const DEFERRED_FIRST: readonly MoneyKind[] = ["cash", "deferred", "taxable", "taxFree"];

const EARLY_PENALTY = 0.1;
/** Years until converted money is as free as what was paid in. */
const WAIT = 5;

const hasPenalty = (account: DefinedContributionAccount, age: number): boolean =>
  isTaxDeferred(account) && account.earlyWithdrawalPenaltyEnabled && age < (account.qualifiedWithdrawalAge ?? 59.5);

/**
 * The plan's own withdrawal rules first, then cash, taxable, tax-deferred and tax-free accounts, or the
 * order in the settings. `mix` is what comes from tax-deferred accounts ahead of that order.
 */
function withdrawalSources(
  plan: PlanData, state: SimulationState, ageOf: (account: DefinedContributionAccount) => number, mix: number,
): WithdrawalSource[] {
  const order = plan.settings.drawOrder === "deferredFirst" ? DEFERRED_FIRST : KIND_ORDER;
  // Money that costs a penalty waits for the brokerage account and for what was paid into a Roth.
  const place = ({ account, kind, paidIn, recent, earlyGrowth }: WithdrawalSource): number => {
    const last = KIND_ORDER.length;
    if (paidIn) return last;
    if (recent) return last + 1;
    if (hasPenalty(account, ageOf(account))) return last + 2;
    return earlyGrowth ? last + 3 : order.indexOf(kind);
  };
  const rank = new Map<string, number>();
  for (const rule of plan.cashFlowPriorities) {
    if (rule.action !== "withdraw" || !rule.drawdownAccountId) continue;
    const order = rule.drawdownPriority ?? 99;
    rank.set(rule.drawdownAccountId, Math.min(order, rank.get(rule.drawdownAccountId) ?? Infinity));
  }
  const accounts = plan.accounts.filter((account) => account.allowWithdrawals !== "never");
  const convertedInto = plan.accounts.find(takesConversions)?.id;
  const sources = accounts.flatMap((account): WithdrawalSource[] => {
    const available = Math.max(0, state.balances[account.id] ?? 0);
    const basis = state.basis[account.id];
    const gainShare = basis === undefined || available <= 0 ? 0 : Math.max(0, 1 - basis / available);
    const source = { account, kind: moneyKind(account), available, gainShare };
    if (!isRothSavings(account) || ageOf(account) >= (account.qualifiedWithdrawalAge ?? 59.5)) return [source];
    const free = Math.min(available, state.paidIn[account.id] ?? 0);
    const converted = account.id === convertedInto ? Math.min(available - free, state.pastConversions.slice(-WAIT).reduce((sum, amount) => sum + amount, 0)) : 0;
    return [
      { ...source, available: free, paidIn: true },
      { ...source, available: converted, recent: true },
      { ...source, available: available - free - converted, earlyGrowth: true },
    ];
  });
  sources.sort((a, b) => {
    const [first, second] = [rank.get(a.account.id) ?? Infinity, rank.get(b.account.id) ?? Infinity];
    return first === second ? place(a) - place(b) : first - second;
  });
  if (mix <= 0) return sources;
  let left = mix;
  const first: WithdrawalSource[] = [];
  const rest = sources.map((source) => {
    if (source.kind !== "deferred" || hasPenalty(source.account, ageOf(source.account))) return source;
    const now = Math.min(left, source.available);
    left -= now;
    if (now > 0) first.push({ ...source, available: now });
    return { ...source, available: source.available - now };
  });
  const cash = rest.filter((source) => source.kind === "cash");
  return [...cash, ...first, ...rest.filter((source) => source.kind !== "cash")];
}

/** Splits one total across the sources, either in order or in proportion to their balances. */
function splitWithdrawal(sources: WithdrawalSource[], total: number, proportional: boolean): number[] {
  // Each account gives its share. Inside a Roth, what was paid in still comes out before the rest.
  const all = sources.reduce((sum, source) => sum + source.available, 0);
  const left = new Map<string, number>();
  if (proportional) {
    for (const { account, available } of sources) left.set(account.id, (left.get(account.id) ?? 0) + (all > 0 ? (available / all) * total : 0));
  }
  let rest = total;
  return sources.map(({ account, available }) => {
    const used = Math.min(available, proportional ? left.get(account.id) ?? 0 : rest);
    left.set(account.id, (left.get(account.id) ?? 0) - used);
    rest -= used;
    return used;
  });
}

/**
 * The value in [low, high] at which a rising function reaches zero. False position with the
 * Illinois step, so a year needs a handful of tax sums. Ends on the side where `f` is not negative.
 */
export function solveRising(f: (value: number) => number, low: number, high: number): number {
  let fLow = f(low);
  if (fLow >= 0) return low;
  let fHigh = f(high);
  if (fHigh <= 0) return high;
  for (let i = 0; i < 80 && high - low > 1e-7; i++) {
    // Every fourth step halves the range, which keeps jumps in the function from slowing it down.
    let next = i % 4 === 3 ? (low + high) / 2 : high - (fHigh * (high - low)) / (fHigh - fLow);
    if (!(next > low && next < high)) next = (low + high) / 2;
    const value = f(next);
    if (value >= 0) {
      high = next;
      if (value < 1e-7) break;
      fHigh = value;
      fLow /= 2;
    } else {
      low = next;
      fLow = value;
      fHigh /= 2;
    }
  }
  return high;
}

/**
 * Runs one plan year and updates the state. Every dollar is accounted for:
 * income + sales + withdrawals + shortfall = expenses + loan payments + taxes + contributions + money left over + assets bought.
 */
function runYear(
  whole: PlanData,
  state: SimulationState,
  age: number,
  totalReturn: number,
  { expectedSavings, sellHouse = false, harvest = 0 }: { expectedSavings?: number; sellHouse?: boolean; harvest?: number },
): YearlySnapshot {
  const plan = planAt(whole, age);
  const { settings } = plan;
  const year = settings.currentYear + (age - settings.currentAge);
  const partnerAge = settings.partnerAge === undefined ? age : age + settings.partnerAge - settings.currentAge;
  const ageOf = (account: DefinedContributionAccount): number => (account.owner === "partner" ? partnerAge : age);
  const isRetired = age >= (settings.retirementAge ?? 65);

  const income = calculateIncome(plan, year, age);
  const totalIncome = income.earnings + income.socialSecurity;
  const spendingOn = (items: Expense[]): number => calculateExpenseTotal(items, year, settings.currentYear, settings.inflationRate);
  const isLow = isRetired && expectedSavings !== undefined
    && total(state.balances) + state.unallocatedCash < expectedSavings * TRIM_BELOW;
  let trimmed = isLow ? spendingOn(plan.expenses.filter((item) => item.canShrink)) * TRIM : 0;
  const planned = spendingOn(plan.expenses);
  if (isRetired && settings.spendShare !== undefined) {
    // Extras take up what a share of savings and the year's income leave after must-haves and loans.
    const extras = spendingOn(plan.expenses.filter((item) => !item.isEssential));
    const loansDue = plan.liabilities.reduce((sum, loan) => sum + Math.min(state.liabilityBalances[loan.id] ?? 0, loan.monthlyPayment * 12), 0);
    const room = (total(state.balances) + state.unallocatedCash) * settings.spendShare + totalIncome - loansDue - (planned - extras);
    trimmed = extras - Math.min(extras * MAX_EXTRAS, Math.max(0, room));
  }
  let expenses = planned - trimmed;
  const firstSales = sellAssets(plan, state, year, sellHouse);
  let saleProceeds = firstSales.proceeds;
  let saleGains = firstSales.gains;
  // Things bought later in the plan enter at their cost in the year of purchase, in today's dollars grown to that year.
  let assetPurchases = 0;
  for (const asset of plan.realAssets) {
    if (asset.purchaseYear > settings.currentYear && asset.purchaseYear === year) {
      const cost = inflationAdjust(Math.max(0, asset.purchasePrice || asset.currentValue), year, settings.currentYear, settings.inflationRate);
      state.assetValues[asset.id] = cost;
      state.assetBasis[asset.id] = cost;
      assetPurchases += cost;
    }
  }
  // A thing whose sale year is its purchase year is sold after it is bought, at that cost.
  // Houses bought this year are not sold by sellHouseIfNeeded: they were not owned at the year's start.
  const resale = sellAssets(plan, state, year, false);
  saleProceeds += resale.proceeds;
  saleGains += resale.gains;
  const loans = payLoans(plan, state, year);
  const withdrawalsBy: Record<MoneyKind, number> = { cash: 0, taxable: 0, deferred: 0, taxFree: 0 };

  // Required distributions use last year's closing balance, which is today's opening balance.
  let rmds = 0;
  for (const account of plan.accounts) {
    if (account.rmdType !== "own" || !isTaxDeferred(account)) continue;
    const amount = calcRMD(state.balances[account.id], ageOf(account), year - ageOf(account));
    state.balances[account.id] -= amount;
    rmds += amount;
  }
  withdrawalsBy.deferred += rmds;

  const isDuring = (span: { fromAge: number; toAge?: number }): boolean => age >= span.fromAge && age <= (span.toAge ?? Infinity);
  const inYear = (amount: number): number => inflationAdjust(amount, year, settings.currentYear, settings.inflationRate);

  // A conversion is income of the year, but no bill is paid from it. Required distributions can't be converted.
  let converted = 0;
  const roth = plan.accounts.find(takesConversions);
  // Money that was converted five years ago is as free as what was paid in.
  const ripe = state.pastConversions.length - WAIT;
  if (roth && ripe >= 0) {
    state.paidIn[roth.id] += state.pastConversions[ripe];
    state.pastConversions[ripe] = 0;
  }
  if (settings.conversion && roth && isDuring(settings.conversion)) {
    let left = inYear(settings.conversion.amount);
    for (const account of plan.accounts) {
      if (!isTaxDeferred(account)) continue;
      const amount = Math.min(left, state.balances[account.id]);
      state.balances[account.id] -= amount;
      left -= amount;
      converted += amount;
    }
    state.balances[roth.id] += converted;
  }

  state.pastConversions.push(converted);

  // Selling and buying back leaves the account as large as it was, with the gain taxed now.
  let harvested = 0;
  if (harvest > 0) {
    for (const account of plan.accounts) {
      if (state.basis[account.id] === undefined) continue;
      const amount = Math.min(harvest - harvested, Math.max(0, state.balances[account.id] - state.basis[account.id]));
      state.basis[account.id] += amount;
      harvested += amount;
    }
  }

  // Dividends from a brokerage account are taxed each year even when they stay invested.
  let dividends = 0;
  for (const account of plan.accounts) {
    if (!isTaxableAccount(account) || !account.dividendYield) continue;
    const amount = state.balances[account.id] * account.dividendYield;
    state.basis[account.id] += amount;
    dividends += amount;
  }

  const rules = rulesFor(year);
  const growth = ruleGrowth(rules, year, settings.inflationRate);
  const taxFor = (deferredIn: number, deferredOut: number, gains: number): TaxBill => taxBill({
    year,
    filingStatus: settings.filingStatus,
    wages: income.wages,
    ordinary: income.taxableEarnings + rmds + converted + deferredOut - deferredIn,
    gains: dividends + saleGains + harvested + gains,
    socialSecurity: income.taxedSocialSecurity,
    over65: countOver65(settings, age, partnerAge),
    stateRate: settings.stateTaxRate ?? 0,
  }, rules, growth);

  // Health coverage depends on income, and so on the withdrawals that pay for it.
  const cover = coverNeeds(settings, age, partnerAge);
  // The price is the one at the age work ends, also after the death of a partner.
  const pricedAt = Math.max(healthCoverStartAge(whole.settings), settings.currentAge);
  const away = isAbroad(settings, age);
  const from65 = away && isRetired ? countOver65(settings, age, partnerAge) * inYear(settings.abroad?.healthFrom65 ?? 0) : 0;
  const premium = cover.buying.reduce((sum, person) => sum + agePrice(person, pricedAt, rules), 0) * inYear(settings.health?.premium ?? 0) + from65;
  // The credit is for cover from the Marketplace, which needs a home in the US: https://www.healthcare.gov/quick-guide/eligibility/
  const hasCredit = premium > 0 && !away;
  const medicare = cover.onMedicare === 0 ? 0
    : cover.onMedicare * medicarePremium(state.pastIncome.at(-2) ?? 0, settings.filingStatus, rules, growth);
  const creditIncomeOf = (item: TaxBill): number => item.adjustedGross + income.taxedSocialSecurity - item.taxableSocialSecurity;
  const creditFor = (item: TaxBill): number =>
    (hasCredit ? premiumCredit(premium, creditIncomeOf(item), cover.household, rules, growth) : 0);
  /** The country of a life abroad takes its share on top of US tax. */
  const abroadTaxOn = (item: TaxBill): number => (away ? (settings.abroad?.extraTax ?? 0) * creditIncomeOf(item) : 0);
  const dueOn = (item: TaxBill): number => item.total + abroadTaxOn(item) + premium + medicare - creditFor(item);
  const beforeTax = totalIncome + saleProceeds + rmds - expenses - loans.payments - assetPurchases;

  // Savings are cut back, lowest priority first, when income doesn't cover them.
  const plannedSaving = plannedContributions(plan, year, income.earnings);
  const leftAfter = (items: Contribution[]): number => {
    let total = 0;
    let deferred = 0;
    for (const { account, amount } of items) {
      total += amount;
      if (isTaxDeferred(account)) deferred += amount;
    }
    return beforeTax - total - dueOn(taxFor(deferred, 0, 0));
  };
  let contributions = plannedSaving;
  if (leftAfter(plannedSaving) < 0) {
    const plannedTotal = plannedSaving.reduce((sum, item) => sum + item.amount, 0);
    const cut = solveRising((value) => leftAfter(limitContributions(plannedSaving, plannedTotal - value)), 0, plannedTotal);
    const budget = plannedTotal - cut;
    contributions = limitContributions(plannedSaving, budget);
  }
  for (const { account, amount } of contributions) {
    state.balances[account.id] += amount;
    if (state.basis[account.id] !== undefined) state.basis[account.id] += amount;
    if (state.paidIn[account.id] !== undefined) state.paidIn[account.id] += amount;
  }
  const contributed = contributions.reduce((sum, item) => sum + item.amount, 0);
  const deferredIn = contributions.reduce((sum, item) => sum + (isTaxDeferred(item.account) ? item.amount : 0), 0);
  const employerMatch = applyEmployerMatch(plan, state, year, contributions);

  let bill = taxFor(deferredIn, 0, 0);
  let penalty = 0;
  let gains = 0;
  /** Taxes, the penalty and health premiums. */
  let due = dueOn(bill);
  let net = beforeTax - contributed - due;
  let withdrawals = rmds;
  let shortfall = 0;

  if (net < 0) {
    const fromCash = Math.min(state.unallocatedCash, -net);
    state.unallocatedCash -= fromCash;
    withdrawals += fromCash;
    withdrawalsBy.cash += fromCash;
    net += fromCash;
  }

  if (net < -1e-6) {
    // Withdraw enough to cover the gap and the tax that the withdrawal itself causes.
    const mix = settings.drawMix && isRetired && isDuring(settings.drawMix) ? Math.max(0, inYear(settings.drawMix.amount) - rmds) : 0;
    const sources = withdrawalSources(plan, state, ageOf, mix);
    const available = sources.reduce((sum, source) => sum + source.available, 0);
    const proportional = settings.withdrawalStrategy === "proportional";
    const costOf = (total: number): { taken: number[]; bill: TaxBill; penalty: number; gains: number; due: number } => {
      const taken = splitWithdrawal(sources, total, proportional);
      let deferredOut = 0;
      let earlyPenalty = 0;
      let sold = 0;
      taken.forEach((amount, index) => {
        const { account, kind, gainShare, earlyGrowth, recent } = sources[index];
        sold += amount * gainShare;
        if (earlyGrowth) deferredOut += amount;
        if (earlyGrowth || recent) {
          earlyPenalty += amount * EARLY_PENALTY;
        }
        if (kind !== "deferred") return;
        deferredOut += amount;
        if (hasPenalty(account, ageOf(account))) {
          earlyPenalty += amount * (account.earlyWithdrawalPenaltyRate === undefined ? EARLY_PENALTY : account.earlyWithdrawalPenaltyRate / 100);
        }
      });
      const nextBill = taxFor(deferredIn, deferredOut, sold);
      return { taken, bill: nextBill, penalty: earlyPenalty, gains: sold, due: dueOn(nextBill) + earlyPenalty };
    };
    const gap = -net;
    const left = (value: number): number => value - (costOf(value).due - due) - gap;
    // One dollar over the income limit loses the whole health credit, so staying under it is tried first.
    let from = 0;
    let upTo = available;
    if (hasCredit) {
      const limit = creditLimit(cover.household, rules, growth) - 0.01;
      const over = (value: number): number => creditIncomeOf(costOf(value).bill) - limit;
      if (over(0) < 0 && over(available) > 0) {
        const edge = solveRising(over, 0, available);
        if (left(edge) >= 0) upTo = edge;
        else from = edge;
      }
    }
    const total = solveRising(left, from, upTo);
    const cost = costOf(total);
    cost.taken.forEach((amount, index) => {
      const { account, kind, gainShare, paidIn, recent } = sources[index];
      if (paidIn) state.paidIn[account.id] -= amount;
      if (recent) {
        let used = amount;
        for (let i = Math.max(0, state.pastConversions.length - WAIT); i < state.pastConversions.length; i++) {
          const part = Math.min(used, state.pastConversions[i]);
          state.pastConversions[i] -= part;
          used -= part;
        }
      }
      state.balances[account.id] -= amount;
      withdrawalsBy[kind] += amount;
      if (state.basis[account.id] !== undefined) state.basis[account.id] -= amount * (1 - gainShare);
    });
    withdrawals += total;
    net += total - (cost.due - due);
    ({ bill, penalty, gains, due } = cost);
  }

  if (net < -SHORTFALL_TOLERANCE) shortfall = -net;
  if (shortfall > 0 && settings.failWhen === "mustHaves") {
    // Nice-to-haves go unpaid first. Only a must-have that can't be paid counts as running out.
    const niceToHaves = spendingOn(plan.expenses.filter((item) => !item.isEssential));
    const cut = Math.min(shortfall, Math.max(0, niceToHaves - trimmed));
    trimmed += cut;
    expenses -= cut;
    shortfall = shortfall - cut > SHORTFALL_TOLERANCE ? shortfall - cut : 0;
  }
  const leftover = Math.max(0, net);
  const target = settings.surplus === "brokerage"
    ? plan.accounts.find((account) => isTaxableAccount(account)) : undefined;
  if (target) {
    state.balances[target.id] += leftover;
    state.basis[target.id] += leftover;
  } else {
    state.unallocatedCash += leftover;
  }

  for (const account of plan.accounts) {
    if (account.accountType === "CashBalance") continue;
    state.balances[account.id] = Math.max(0, state.balances[account.id] * (1 + totalReturn));
  }
  for (const asset of plan.realAssets) {
    state.assetValues[asset.id] *= 1 + asset.growthRate;
  }

  const credit = creditFor(bill);
  state.pastIncome.push(bill.adjustedGross);
  const savings = total(state.balances) + state.unallocatedCash;
  const totalAssets = savings + total(state.assetValues);
  const totalLiabilities = total(state.liabilityBalances);
  const overseas = plan.realAssets.reduce((sum, asset) => sum + (asset.assetType === "overseas" ? state.assetValues[asset.id] : 0), 0);

  return {
    year,
    age,
    accounts: { ...state.balances },
    unallocatedCash: state.unallocatedCash,
    savings,
    unrealizedGains: Object.entries(state.basis).reduce((sum, [id, basis]) => sum + Math.max(0, state.balances[id] - basis), 0),
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
    ...(overseas > 0 ? { overseas } : {}),
    income: totalIncome,
    socialSecurity: income.socialSecurity,
    expenses: expenses + premium + medicare - credit,
    trimmed,
    health: { premium, credit, medicare },
    converted,
    harvested,
    saleProceeds,
    ...(assetPurchases > 0 ? { assetPurchases } : {}),
    loanPayments: loans.payments,
    loanInterest: loans.interest,
    contributions: contributed,
    leftover,
    employerMatch,
    withdrawals,
    withdrawalsBy,
    rmds,
    taxes: bill.total + penalty + abroadTaxOn(bill),
    taxParts: { income: bill.income, gains: bill.gains, payroll: bill.payroll, state: bill.state, penalty, abroad: abroadTaxOn(bill) },
    taxableOrdinary: bill.taxableOrdinary,
    taxableGains: bill.taxableGains,
    adjustedGross: bill.adjustedGross,
    creditIncome: creditIncomeOf(bill),
    realizedGains: dividends + saleGains + harvested + gains,
    shortfall,
  };
}

export function countOver65(settings: PlanData["settings"], age: number, partnerAge: number): number {
  return (age >= 65 ? 1 : 0) + (settings.filingStatus === "marriedFilingJointly" && partnerAge >= 65 ? 1 : 0);
}

/** More gains that would still be taxed at 0% in a year, without losing the health credit. */
export function gainsRoom(plan: PlanData, year: YearlySnapshot): number {
  // The limits of that year: single after the death of a partner.
  const { settings } = planAt(plan, year.age);
  const rules = rulesFor(year.year);
  const growth = ruleGrowth(rules, year.year, settings.inflationRate);
  const partnerAge = settings.partnerAge === undefined ? year.age : year.age + settings.partnerAge - settings.currentAge;
  const seniors = countOver65(settings, year.age, partnerAge);
  const deduction = standardDeduction(settings.filingStatus, seniors, rules, growth);
  const unused = Math.max(0, deduction
    + seniorDeduction(settings.filingStatus, seniors, year.adjustedGross, year.year) - year.adjustedGross);
  const room = rules.gains[settings.filingStatus][0] * growth + unused - year.taxableOrdinary - year.taxableGains;
  const { household } = coverNeeds(settings, year.age, partnerAge);
  const cap = year.health.credit > 0 ? creditLimit(household, rules, growth) - year.creditIncome - 1 : Infinity;
  return Math.max(0, Math.min(room, cap));
}

export interface MarketYear {
  stocks: number;
  bonds: number;
}

/**
 * Runs the whole plan with the market returns that `marketFor` gives for each plan year. `expected`
 * is the yearly savings with average returns, which spending that can shrink is measured against.
 */
export function simulatePlan(
  original: PlanData,
  marketFor: (yearIndex: number) => MarketYear,
  expected?: readonly number[],
): YearlySnapshot[] {
  const plan = preparePlan(original);
  const { settings } = plan;
  const state = createSimulationState(plan);
  const snapshots: YearlySnapshot[] = [];
  const badFrom = Math.max(settings.currentAge, settings.retirementAge ?? 65);
  const badYears = settings.badStart
    ? HISTORICAL_RETURNS.filter((item) => item.year >= BAD_START.from && item.year < BAD_START.from + BAD_START.years)
      .map((item) => inPlanTerms(item, settings.inflationRate))
    : [];
  for (let age = settings.currentAge; age <= settings.maxAge; age++) {
    const market = badYears[age - badFrom] ?? marketFor(age - settings.currentAge);
    const totalReturn = market.stocks * settings.stockAllocation + market.bonds * settings.bondAllocation - (settings.feeRate ?? 0);
    const expectedSavings = expected?.[age - settings.currentAge - 1];
    const before = settings.sellHouseIfNeeded ? copyState(state) : null;
    const { harvest } = settings;
    const harvests = harvest !== undefined && age >= harvest.fromAge && age <= harvest.toAge;
    const untouched = harvests ? copyState(state) : null;
    let sellHouse = false;
    let snapshot = runYear(plan, state, age, totalReturn, { expectedSavings });
    const hasHouse = before !== null && plan.realAssets.some((item) => item.assetType === "house" && before.assetValues[item.id] > 0);
    if (before && hasHouse && snapshot.shortfall > 0) {
      Object.assign(state, before);
      sellHouse = true;
      snapshot = runYear(plan, state, age, totalReturn, { expectedSavings, sellHouse });
    }
    const room = untouched && snapshot.shortfall === 0 ? gainsRoom(plan, snapshot) : 0;
    if (untouched && room > 1) {
      // The room only shows once the year has been worked out, so the year is run again with the gains in it.
      // Gains can shrink the credit and so call for more withdrawals. If that loses the credit, fewer gains are taken.
      const hadCredit = snapshot.health.credit > 0;
      for (const share of [1, 0.7, 0.4, 0]) {
        Object.assign(state, copyState(untouched));
        snapshot = runYear(plan, state, age, totalReturn, { expectedSavings, sellHouse, harvest: room * share });
        if (!hadCredit || snapshot.health.credit > 0) break;
      }
    }
    snapshots.push(snapshot);
  }
  return snapshots;
}

/** The savings that spending cuts are measured against, or nothing when no spending can shrink. */
export function expectedSavings(plan: PlanData): number[] | undefined {
  if (!plan.expenses.some((item) => item.canShrink)) return undefined;
  // A bad start is what the cuts are for, so it can't be part of what they are measured against.
  const calm = plan.settings.badStart ? { ...plan, settings: { ...plan.settings, badStart: false } } : plan;
  return runProjection(calm).map((year) => year.savings);
}

export function runProjection(plan: PlanData): YearlySnapshot[] {
  const market: MarketYear = { stocks: plan.settings.expectedReturn ?? 0.07, bonds: BOND_RETURN };
  return simulatePlan(plan, () => market);
}

/** Whether money that nobody needs piles up in cash to more than a small part of the savings at the end. */
export function leavesCashIdle(plan: PlanData): boolean {
  if (plan.settings.surplus === "brokerage") return false;
  const last = runProjection(plan).at(-1);
  return last !== undefined && last.unallocatedCash > last.savings * 0.02;
}
