/**
 * Uniform Lifetime Table, 26 CFR 1.401(a)(9)-9(c) (also IRS Publication 590-B, Appendix B, Table III).
 * https://www.ecfr.gov/current/title-26/chapter-I/subchapter-A/part-1/subject-group-ECFR6f8c3724b50e44d/section-1.401(a)(9)-9
 */
export const UNIFORM_LIFETIME_TABLE: Readonly<Record<number, number>> = {
  72: 27.4, 73: 26.5, 74: 25.5, 75: 24.6, 76: 23.7, 77: 22.9, 78: 22.0, 79: 21.1,
  80: 20.2, 81: 19.4, 82: 18.5, 83: 17.7, 84: 16.8, 85: 16.0, 86: 15.2, 87: 14.4,
  88: 13.7, 89: 12.9, 90: 12.2, 91: 11.5, 92: 10.8, 93: 10.1, 94: 9.5, 95: 8.9,
  96: 8.4, 97: 7.8, 98: 7.3, 99: 6.8, 100: 6.4, 101: 6.0, 102: 5.6, 103: 5.2,
  104: 4.9, 105: 4.6, 106: 4.3, 107: 4.1, 108: 3.9, 109: 3.7, 110: 3.5, 111: 3.4,
  112: 3.3, 113: 3.1, 114: 3.0, 115: 2.9, 116: 2.8, 117: 2.7, 118: 2.5, 119: 2.3,
  120: 2.0,
};

/**
 * First age with a required distribution: 73, or 75 for people born in 1960 or later.
 * https://www.federalregister.gov/documents/2024/07/19/2024-14542/required-minimum-distributions
 * The final rule leaves 1959 births open; this uses 73 for them.
 */
export function rmdStartAge(birthYear: number): 73 | 75 {
  return birthYear >= 1960 ? 75 : 73;
}

export function getRmdFactor(age: number): number | undefined {
  return UNIFORM_LIFETIME_TABLE[Math.min(age, 120)];
}

/** Required distribution for the year: last year-end balance divided by the table factor. */
export function calcRMD(priorYearEndBalance: number, age: number, birthYear: number): number {
  if (age < rmdStartAge(birthYear)) return 0;
  const factor = getRmdFactor(age);
  return factor === undefined ? 0 : Math.max(0, priorYearEndBalance) / factor;
}
