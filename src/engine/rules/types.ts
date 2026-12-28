export type FilingStatus = "single" | "marriedFilingJointly";

/** Upper end of the bracket in dollars, and its rate. */
export type Bracket = readonly [upTo: number, rate: number];

export interface RuleSource {
  topic: string;
  title: string;
  url: string;
  /** The day the figures were read on the official page. */
  readOn: string;
}

/** Everything that is set by law or by an agency for one tax year. */
export interface TaxRules {
  year: number;
  income: Record<FilingStatus, readonly Bracket[]>;
  standardDeduction: Record<FilingStatus, number>;
  /** Extra standard deduction for each person aged 65 or older. */
  extraDeduction65: Record<FilingStatus, number>;
  /** Taxable income up to which long-term gains are taxed at 0%, then at 15%. Above that it is 20%. */
  gains: Record<FilingStatus, readonly [zeroUpTo: number, fifteenUpTo: number]>;
  payroll: { socialSecurityRate: number; wageBase: number; medicareRate: number };
  /** Average monthly pay up to which Social Security replaces 90% and then 32%. Above that it is 15%. */
  benefit: { bends: readonly [first: number, second: number] };
  /** What one person can save in a year. Catch-up amounts come on top. */
  limits: { plan401k: number; catchUp50: number; catchUp60: number; ira: number; iraCatchUp50: number };
  health: {
    /** Poverty line for a household of one, and what each more person adds. The 48 states and DC. */
    povertyLine: { first: number; more: number };
    /** What a household pays for the reference plan: up to this share of the poverty line, from and to this share of income. */
    creditSteps: readonly (readonly [upTo: number, from: number, to: number])[];
    /** What the same plan costs at each age, against the price at 21. The first is for 40, and 64 is the last. Some states set their own. */
    ageCurve: { from: number; ratios: readonly number[] };
    /** Medicare Part B a month for one person. */
    partB: number;
    /** Added a month to Part B and drug cover, for one person, from income above these amounts. */
    surcharges: readonly { above: Record<FilingStatus, number>; partB: number; partD: number }[];
  };
  /** What one person can leave without federal estate tax, and give to each person in a year without a form. */
  estate: { exclusion: number; yearlyGift: number };
  sources: readonly RuleSource[];
}

/** Amounts that are fixed in law and do not rise with inflation. */
export const FIXED_RULES = {
  netInvestmentRate: 0.038,
  extraMedicareRate: 0.009,
  /** For each person of 65 or older, on top of the standard deduction. It shrinks above an income and ends with 2028. */
  seniorDeduction: { amount: 6_000, from: { single: 75_000, marriedFilingJointly: 150_000 } satisfies Record<FilingStatus, number>, rate: 0.06, lastYear: 2028 },
  surtaxFrom: { single: 200_000, marriedFilingJointly: 250_000 } satisfies Record<FilingStatus, number>,
  sources: [
    {
      topic: "Extra deduction from 65, through 2028",
      title: "IRS Schedule 1-A, part V (draft for 2026)",
      url: "https://www.irs.gov/pub/irs-dft/f1040s1a--dft.pdf",
      readOn: "2026-12-26",
    },
    {
      topic: "Net investment income tax",
      title: "IRS questions and answers on the net investment income tax",
      url: "https://www.irs.gov/newsroom/questions-and-answers-on-the-net-investment-income-tax",
      readOn: "2026-12-25",
    },
    {
      topic: "Additional Medicare tax",
      title: "IRS questions and answers for the Additional Medicare Tax",
      url: "https://www.irs.gov/businesses/small-businesses-self-employed/questions-and-answers-for-the-additional-medicare-tax",
      readOn: "2026-12-25",
    },
  ] satisfies readonly RuleSource[],
} as const;
