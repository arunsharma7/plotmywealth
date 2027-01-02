// Core financial domain types

export type AccountType = "401k" | "IRA" | "RothIRA" | "RRSP" | "TFSA" | "AfterTax" | "CashBalance";

export interface DefinedContributionAccount {
  id: string;
  accountType: AccountType;
  accountName: string;
  owner: "me" | "partner" | "joint";
  startingBalance: number;
  costBasis: number;
  growthRateMode: "planDefault" | "fixed" | "advanced";
  growthRate?: number;
  dividendYield?: number;
  bondAllocationMode: "planDefault" | "accountOverride";
  bondAllocationPercent?: number;
  allowWithdrawals: "always" | "never" | "afterQualifiedAge" | "afterSpecificYear";
  qualifiedWithdrawalAge?: number;
  displayAsLiquid: "always" | "never" | "whenWithdrawalsAllowed" | "afterQualifiedAge";
  earlyWithdrawalPenaltyEnabled: boolean;
  earlyWithdrawalPenaltyRate?: number;
  isRoth: boolean;
  allowRothConversion: boolean;
  seppEnabled: boolean;
  seppStartYear?: number;
  rmdType: "none" | "inherited" | "own";
  /** Who inherits it, in the person's own words. */
  goesTo?: string;
}

/** A moment in the plan that a date can follow, so that it moves when the moment does. */
export type PlanEvent = "retirement" | "partnerRetirement" | "medicare";

/** A moment someone names, at an age of the plan owner. Dates can follow it. */
export interface CustomMilestone {
  id: string;
  name: string;
  /** In the plan owner's age. */
  age: number;
}

interface Dated {
  startYear: number;
  endYear?: number;
  /** Starts in the year of this event. Wins over startYear. */
  startEvent?: PlanEvent;
  /** The year before this event is the last one. Wins over endYear. */
  endEvent?: PlanEvent;
  /** Starts in this milestone's year. Wins over startEvent and startYear. */
  startMilestoneId?: string;
  /** The year before this milestone is the last one. Wins over endEvent and endYear. */
  endMilestoneId?: string;
}

export interface IncomeSource extends Dated {
  id: string;
  incomeType: "salary" | "pension" | "socialSecurity" | "rentalIncome" | "annuity" | "other";
  name: string;
  owner: "me" | "partner";
  amount: number;
  currencyMode: "todaysCurrency" | "actualCurrency";
  changeMode: "none" | "fixedGrowth";
  changeRate?: number;
  isTaxable: boolean;
  employerMatchPercent?: number;
  employerMatchLimit?: number;
  employerMatchCap?: number;
  ssaEstimatesApplied?: boolean;
  includeCOLA?: boolean;
}

export interface Expense extends Dated {
  id: string;
  name: string;
  category: ExpenseCategory;
  amount: number;
  currencyMode: "todaysCurrency" | "actualCurrency";
  changeMode: "none" | "fixedGrowth";
  changeRate?: number;
  linkedAssetId?: string;
  isEssential: boolean;
  /** In retirement, cut by a fifth in years when savings are well below what the plan expects. */
  canShrink?: boolean;
}

export type ExpenseCategory =
  | "housing" | "transportation" | "food" | "healthcare"
  | "insurance" | "debt" | "discretionary" | "taxes" | "other";

export interface Liability {
  id: string;
  name: string;
  liabilityType: "mortgage" | "studentLoan" | "carLoan" | "creditCard" | "other";
  currentBalance: number;
  interestRate: number;
  monthlyPayment: number;
  payoffYear?: number;
  /** What the loan is for. It is paid off when that is sold. */
  linkedAssetId?: string;
  isPaidOff: boolean;
  interestIsTaxDeductible: boolean;
}

export interface RealAsset {
  id: string;
  assetType: "house" | "car" | "overseas" | "other";
  name: string;
  purchaseYear: number;
  purchasePrice: number;
  currentValue: number;
  growthRate: number;
  sellYear?: number;
  /** Agent and closing costs, 6 for 6% of the price. Missing means none. */
  saleCostPercent?: number;
  /** Who inherits it, in the person's own words. */
  goesTo?: string;
  expectedSalePrice?: number;
  capitalGainsTaxRate?: number;
  /** For display and audit only: the 3-letter code of the money the amount was entered in, such as INR or EUR. The engine works in dollars. */
  sourceCurrency?: string;
  /** For display and audit only: the original amount in `sourceCurrency`. */
  sourceAmount?: number;
  /** For display and audit only: dollars per 1 unit of `sourceCurrency` on the day of conversion. */
  conversionRate?: number;
  /** For display and audit only: the day (YYYY-MM-DD) the rate was fetched or entered. */
  convertedOn?: string;
}

export interface CashFlowPriority {
  id: string;
  name: string;
  priority: number;
  action: "saveToAccount" | "payOffDebt" | "buyAsset" | "investExtra" | "withdraw";
  targetAccountId?: string;
  contributionType: "percentOfEarnings" | "percentOfEarningsUpToLimit" | "amountInTodaysCurrency" | "amountInActualCurrency";
  contributionAmount: number;
  startYear: number;
  endYear?: number;
  /** Starts in the year of this event. Wins over startYear. */
  startEvent?: PlanEvent;
  /** The year before this event is the last one. Wins over endYear. */
  endEvent?: PlanEvent;
  /** Starts in this milestone's year. Wins over startEvent and startYear. */
  startMilestoneId?: string;
  /** The year before this milestone is the last one. Wins over endEvent and endYear. */
  endMilestoneId?: string;
  contributionsAreFixed: boolean;
  reduceEmployerContributionIfShort: boolean;
  drawdownAccountId?: string;
  drawdownPriority?: number;
}

export type PlanGuess = "socialSecurity" | "returns" | "spending" | "accounts";

/** What health coverage costs after work ends. Missing parts are left out of the plan. */
export interface HealthCover {
  /** Full price a year for one person at the age work ends, before any credit, in today's dollars. It rises with age after that. Zero or missing leaves it out. */
  premium?: number;
  /** People on the tax return, which sets the poverty line. Missing means the owner and a partner on a joint return. */
  household?: number;
  /** Adds Medicare premiums from 65, with the extra for higher incomes. */
  medicare?: boolean;
  /** Keeps employer cover for both of you until the later of your two retirements. Missing means it ends when your own work ends. */
  coverUntilBothRetire?: boolean;
}

/** One move to another country, with costs and tax as the person expects them. */
export interface LifeAbroad {
  country: string;
  fromAge: number;
  /** Spending there as a share of the plan's own, 0.8 for 80%. */
  livingCost: number;
  /** Tax there on top of US tax, as a share of all income. */
  extraTax: number;
  /** Yearly change of the dollar against the money there, -0.01 for a dollar that loses 1% a year. Missing means none. */
  dollarChange?: number;
  /** Code of the money there, such as EUR, and what one unit costs in dollars. Only for showing amounts. */
  currency?: string;
  rate?: number;
  /** Health coverage there before 65, a year each at the age work ends. Missing means the plan's own full price in the US. */
  healthCost?: number;
  /** Health coverage there from 65, a year each. Medicare mostly doesn't pay abroad. Missing means none. */
  healthFrom65?: number;
  /** Some states go on taxing people who leave. Missing means that state tax ends. */
  keepsStateTax?: boolean;
}

export interface PlanSettings {
  name: string;
  currentYear: number;
  currentAge: number;
  retirementAge?: number;
  maxAge: number;
  inflationRate: number;
  investmentReturnMode: "fixed" | "historical" | "monteCarlo" | "customSequence";
  expectedReturn?: number;
  stockAllocation: number;
  bondAllocation: number;
  withdrawalStrategy: "proportional" | "fixedPercent";
  withdrawalRate?: number;
  retirementSpending?: number;
  monteCarloRuns: number;
  filingStatus: "single" | "marriedFilingJointly";
  socialSecurityStartAge?: number;
  socialSecurityAmount?: number;
  /** One flat rate for state income tax, 0.05 for 5%. Missing means none. */
  stateTaxRate?: number;
  /** The partner's age in currentYear. Missing means the same age as the owner of the plan. */
  partnerAge?: number;
  /** The partner's retirement age. Missing means the partner retires the same year you do. */
  partnerRetirementAge?: number;
  /** Named moments in the plan, at an age of the plan owner. Dates and savings rules can follow them. */
  milestones?: CustomMilestone[];
  /** Where money goes that is left over at the end of a year. Missing means cash, which earns nothing. */
  surplus?: "cash" | "brokerage";
  /** What counts as running out. Missing means any bill. */
  failWhen?: "anyBill" | "mustHaves";
  /** Sells the house in the first year that would otherwise fall short. */
  sellHouseIfNeeded?: boolean;
  /** Yearly cost of the investments, 0.002 for 0.2%. Missing means none. */
  feeRate?: number;
  /** Pays what the Social Security trustees expect without a change in law. Missing means the full benefit. */
  lowerSocialSecurity?: boolean;
  /** The first ten years of retirement repeat a bad stretch of history. */
  badStart?: boolean;
  /** Which savings pay first. Missing means brokerage, then 401(k) and IRA, then Roth. Cash always goes first. */
  drawOrder?: "brokerageFirst" | "deferredFirst";
  /** Takes up to this much a year from the 401(k) and IRA before the brokerage, in today's dollars. */
  drawMix?: { amount: number; fromAge: number };
  /** In retirement, extras follow savings: spending aims at this share of them each year, 0.04 for 4%. */
  spendShare?: number;
  /** Moves money from the 401(k) and IRA to a Roth every year, in today's dollars. */
  conversion?: { amount: number; fromAge: number; toAge: number };
  /** Sells and buys back brokerage investments to use up the 0% rate on gains. */
  harvest?: { fromAge: number; toAge: number };
  health?: HealthCover;
  abroad?: LifeAbroad;
  /** From this age the owner of the plan lives on without their partner, on this share of the spending. */
  alone?: { age: number; spendingShare: number };
  /** The tax rate of the people who inherit, and their state estate tax: one that the app knows, or "none". Missing means nobody said. */
  estate?: { heirTaxRate?: number; state?: "WA" | "none" };
  /** Figures that the app filled in and nobody has checked yet. */
  guesses?: PlanGuess[];
}

export interface YearlySnapshot {
  year: number;
  age: number;
  accounts: { [id: string]: number };
  /** Leftover income that no savings rule placed; part of totalAssets. */
  unallocatedCash: number;
  /** Everything that can be spent: all accounts and leftover cash, without a house or other things owned. */
  savings: number;
  /** Growth in brokerage accounts that no tax was paid on yet. Part of savings. */
  unrealizedGains: number;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  /** What things overseas are worth, out of totalAssets. Missing means none. */
  overseas?: number;
  /** All income, Social Security included. */
  income: number;
  socialSecurity: number;
  /** Spending, without loan payments. */
  expenses: number;
  /** Planned spending that was given up, because savings were low or nothing was left. */
  trimmed: number;
  /** Money from things sold this year, after costs and the loans on them. */
  saleProceeds: number;
  /** Money spent buying real assets this year. Missing when nothing was bought. */
  assetPurchases?: number;
  loanPayments: number;
  /** The part of loanPayments, or of a growing balance, that is interest. */
  loanInterest: number;
  contributions: number;
  /** Money that nothing had a plan for. It went to cash or to a brokerage account. */
  leftover: number;
  /** Paid by the employer on top of contributions. */
  employerMatch: number;
  /** Everything taken out of accounts and cash, required distributions included. */
  withdrawals: number;
  withdrawalsBy: { cash: number; taxable: number; deferred: number; taxFree: number };
  rmds: number;
  /** Health premiums that the plan works out itself. Part of expenses, after the credit. */
  health: { premium: number; credit: number; medicare: number };
  /** Moved from the 401(k) and IRA to a Roth. */
  converted: number;
  /** Gains that were taken early, at the 0% rate. */
  harvested: number;
  /** All tax for the year: the sum of taxParts. */
  taxes: number;
  taxParts: { income: number; gains: number; payroll: number; state: number; penalty: number; abroad: number };
  /** Income that fills the federal brackets, after the standard deduction. */
  taxableOrdinary: number;
  /** Gains after what is left of the standard deduction. */
  taxableGains: number;
  adjustedGross: number;
  /** Income that the health credit goes by: adjusted gross income with all of Social Security. */
  creditIncome: number;
  /** Gains and dividends that were taxed this year. */
  realizedGains: number;
  /** Bills this year that no income or account could cover. Zero means the plan holds. */
  shortfall: number;
}

/** Settings that Taxes and Withdrawals can change. Undefined takes one out of the plan. */
export type MoneyMoves = Pick<PlanSettings, "conversion" | "harvest" | "drawMix" | "drawOrder" | "spendShare">;

/** What a version does differently from its plan. Anything left out follows the plan. */
export interface PlanChanges {
  retirementAge?: number;
  /** Dollars a year more, or less when negative. */
  spending?: number;
  claimingAge?: number;
  trimExtras?: boolean;
  oneCost?: { amount: number; age: number };
  /** Work after retiring, for this many years. */
  partTime?: { amount: number; years: number };
  badStart?: boolean;
  lowerSocialSecurity?: boolean;
  alone?: { age: number; spendingShare: number };
  /** How savings are used and taxed. These replace the plan's own settings of the same name. */
  money?: MoneyMoves;
}

export interface PlanVersion {
  id: string;
  name: string;
  changes: PlanChanges;
}

export interface PlanData {
  settings: PlanSettings;
  accounts: DefinedContributionAccount[];
  income: IncomeSource[];
  expenses: Expense[];
  liabilities: Liability[];
  realAssets: RealAsset[];
  cashFlowPriorities: CashFlowPriority[];
  /** Missing means none. */
  versions?: PlanVersion[];
}
