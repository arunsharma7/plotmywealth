import type { TaxRules } from "./types";

const ALL = Infinity;

export const RULES_2027: TaxRules = {
  year: 2027,
  income: {
    marriedFilingJointly: [
      [25_600, 0.10], [104_050, 0.12], [218_250, 0.22], [416_650, 0.24], [529_100, 0.32], [793_650, 0.35], [ALL, 0.37],
    ],
    single: [
      [12_800, 0.10], [52_025, 0.12], [109_125, 0.22], [208_325, 0.24], [264_550, 0.32], [661_375, 0.35], [ALL, 0.37],
    ],
  },
  standardDeduction: { marriedFilingJointly: 33_200, single: 16_600 },
  extraDeduction65: { marriedFilingJointly: 1_700, single: 2_100 },
  gains: { marriedFilingJointly: [102_100, 633_600], single: [51_050, 563_200] },
  payroll: { socialSecurityRate: 0.062, wageBase: 192_300, medicareRate: 0.0145 },
  benefit: { bends: [1_340, 8_077] },
  limits: { plan401k: 25_500, catchUp50: 8_500, catchUp60: 11_750, ira: 7_500, iraCatchUp50: 1_100 },
  health: {
    // The 2026 guidelines, which cover in 2027 goes by.
    povertyLine: { first: 15_960, more: 5_680 },
    creditSteps: [
      [1.33, 0.0215, 0.0215], [1.5, 0.0323, 0.043], [2, 0.043, 0.0678], [2.5, 0.0678, 0.0866], [3, 0.0866, 0.1022], [4, 0.1022, 0.1022],
    ],
    ageCurve: {
      from: 40,
      ratios: [
        1.278, 1.302, 1.325, 1.357, 1.397, 1.444, 1.5, 1.563, 1.635, 1.706, 1.786, 1.865, 1.952,
        2.04, 2.135, 2.23, 2.333, 2.437, 2.548, 2.603, 2.714, 2.81, 2.873, 2.952, 3,
      ],
    },
    partB: 209.4,
    surcharges: [
      { above: { single: 112_000, marriedFilingJointly: 224_000 }, partB: 83.7, partD: 15.4 },
      { above: { single: 141_000, marriedFilingJointly: 282_000 }, partB: 209.4, partD: 39.7 },
      { above: { single: 177_000, marriedFilingJointly: 354_000 }, partB: 335, partD: 64 },
      { above: { single: 212_000, marriedFilingJointly: 424_000 }, partB: 460.6, partD: 88.3 },
      { above: { single: 500_000, marriedFilingJointly: 750_000 }, partB: 502.4, partD: 96.4 },
    ],
  },
  estate: { exclusion: 15_480_000, yearlyGift: 20_000 },
  sources: [
    {
      topic: "Income tax brackets, standard deduction, capital gains, estates and gifts",
      title: "IRS Revenue Procedure 2026-35",
      url: "https://www.irs.gov/pub/irs-drop/rp-26-35.pdf",
      readOn: "2026-12-25",
    },
    {
      topic: "Payroll tax",
      title: "Social Security Administration, contribution and benefit base",
      url: "https://www.ssa.gov/oact/cola/cbb.html",
      readOn: "2026-12-25",
    },
    {
      topic: "Social Security estimate",
      title: "Social Security Administration, primary insurance amount",
      url: "https://www.ssa.gov/oact/cola/piaformula.html",
      readOn: "2026-12-25",
    },
    {
      topic: "401(k) and IRA limits",
      title: "IRS news release IR-2026-136",
      url: "https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500",
      readOn: "2026-12-25",
    },
    {
      topic: "Health credit before 65",
      title: "IRS Revenue Procedure 2026-26",
      url: "https://www.irs.gov/pub/irs-drop/rp-26-26.pdf",
      readOn: "2026-12-25",
    },
    {
      topic: "Poverty line",
      title: "Department of Health and Human Services, 2026 poverty guidelines",
      url: "https://www.federalregister.gov/documents/2026/01/15/2026-00755/annual-update-of-the-hhs-poverty-guidelines",
      readOn: "2026-12-25",
    },
    {
      topic: "Health premiums by age",
      title: "Centers for Medicare and Medicaid Services, federal age curve",
      url: "https://www.cms.gov/cciio/resources/regulations-and-guidance/downloads/final-guidance-regarding-age-curves-and-state-reporting-12-16-16.pdf",
      readOn: "2026-12-26",
    },
    {
      topic: "Medicare premiums",
      title: "Centers for Medicare and Medicaid Services, 2027 Part B fact sheet",
      url: "https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles",
      readOn: "2026-12-25",
    },
    {
      topic: "Income that Medicare premiums go by",
      title: "Social Security Administration, HI 01101.010",
      url: "https://secure.ssa.gov/poms.nsf/lnx/0601101010",
      readOn: "2026-12-26",
    },
  ],
};
