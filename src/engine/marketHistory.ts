export interface HistoricalReturn {
  year: number;
  /** S&P 500 with dividends. */
  stocks: number;
  /** 10-year US Treasury bond, price change and interest together. This is a return and not a yield. */
  bonds: number;
  /** Change in yearly average US consumer prices. */
  inflation: number;
}

/** Yearly average consumer price index (CPI-U), 1927 to 2025. */
const CPI = [
  17.4, 17.2, 17.2, 16.7, 15.2, 13.6, 12.9, 13.4, 13.7, 13.9, 14.4, 14.1,
  13.9, 14, 14.7, 16.3, 17.3, 17.6, 18, 19.5, 22.3, 24, 23.8, 24.1,
  26, 26.6, 26.8, 26.9, 26.8, 27.2, 28.1, 28.9, 29.2, 29.6, 29.9, 30.3,
  30.6, 31, 31.5, 32.5, 33.4, 34.8, 36.7, 38.8, 40.5, 41.8, 44.4, 49.3,
  53.8, 56.9, 60.6, 65.2, 72.6, 82.4, 90.9, 96.5, 99.6, 103.9, 107.6, 109.6,
  113.6, 118.3, 124, 130.7, 136.2, 140.3, 144.5, 148.2, 152.4, 156.9, 160.5, 163,
  166.6, 172.2, 177.1, 179.9, 184, 188.9, 195.3, 201.6, 207.3, 215.3, 214.5, 218.1,
  224.9, 229.6, 233, 236.7, 237, 240, 245.1, 251.1, 255.7, 258.8, 271, 292.7,
  304.7, 313.7, 321.9,
];

/** Percent a year: stocks, bonds. 1928 to 2025. */
const RETURNS: readonly (readonly [number, number])[] = [
  [43.81, 0.84], [-8.3, 4.2], [-25.12, 4.54], [-43.84, -2.56], [-8.64, 8.79],
  [49.98, 1.86], [-1.19, 7.96], [46.74, 4.47], [31.94, 5.02], [-35.34, 1.38],
  [29.28, 4.21], [-1.1, 4.41], [-10.67, 5.4], [-12.77, -2.02], [19.17, 2.29],
  [25.06, 2.49], [19.03, 2.58], [35.82, 3.8], [-8.43, 3.13], [5.2, 0.92],
  [5.7, 1.95], [18.3, 4.66], [30.81, 0.43], [23.68, -0.3], [18.15, 2.27],
  [-1.21, 4.14], [52.56, 3.29], [32.6, -1.34], [7.44, -2.26], [-10.46, 6.8],
  [43.72, -2.1], [12.06, -2.65], [0.34, 11.64], [26.64, 2.06], [-8.81, 5.69],
  [22.61, 1.68], [16.42, 3.73], [12.4, 0.72], [-9.97, 2.91], [23.8, -1.58],
  [10.81, 3.27], [-8.24, -5.01], [3.56, 16.75], [14.22, 9.79], [18.76, 2.82],
  [-14.31, 3.66], [-25.9, 1.99], [37, 3.61], [23.83, 15.98], [-6.98, 1.29],
  [6.51, -0.78], [18.52, 0.67], [31.74, -2.99], [-4.7, 8.2], [20.42, 32.81],
  [22.34, 3.2], [6.15, 13.73], [31.24, 25.71], [18.49, 24.28], [5.81, -4.96],
  [16.54, 8.22], [31.48, 17.69], [-3.06, 6.24], [30.23, 15], [7.49, 9.36],
  [9.97, 14.21], [1.33, -8.04], [37.2, 23.48], [22.68, 1.43], [33.1, 9.94],
  [28.34, 14.92], [20.89, -8.25], [-9.03, 16.66], [-11.85, 5.57], [-21.97, 15.12],
  [28.36, 0.38], [10.74, 4.49], [4.83, 2.87], [15.61, 1.96], [5.48, 10.21],
  [-36.55, 20.1], [25.94, -11.12], [14.82, 8.46], [2.1, 16.04], [15.89, 2.97],
  [32.15, -9.1], [13.52, 10.75], [1.38, 1.28], [11.77, 0.69], [21.61, 2.8],
  [-4.23, -0.02], [31.21, 9.64], [18.02, 11.33], [28.47, -4.42], [-18.04, -17.83],
  [26.06, 3.88], [24.88, -1.64], [17.78, 7.8],
];

/** Percent a year: stocks, bonds, inflation. 1900 to 1927, worked out by `scripts/early-markets.mjs`. */
const EARLY: readonly (readonly [number, number, number])[] = [
  [18.88, 3.57, 7.16], [20.37, 2.51, -1.52], [5.24, 2.16, 6.38], [-14.41, 2.45, 1.25],
  [31.67, 2.72, -0.07], [19.82, 3.8, 0.95], [7.1, 1.61, 2.55], [-29.51, 2.02, 5.81],
  [45.18, 4.51, -3.67], [19.08, 2.71, 7.99], [-7.76, 3.33, 3.55], [5.91, 3.65, -7.82],
  [8.21, 0.83, 6.6], [-9.31, 6.26, 2.95], [-3.24, 3.78, 1.35], [35.77, 5.52, 0.92],
  [8.85, 2.95, 7.67], [-25.28, 1.6, 17.84], [26.38, 4.78, 17.28], [20.25, 1.26, 15.24],
  [-18.5, 3.78, 15.63], [15.23, 10.73, -10.94], [27.21, 4.53, -6.16], [3.47, 6.53, 1.79],
  [26.13, 5.71, 0.44], [29.11, 5.36, 2.43], [13.92, 6.46, 0.9], [35.73, 3.71, -1.93],
];

export const HISTORY_SOURCES = [
  {
    topic: "Stock and bond returns, 1928 to 2025",
    title: "NYU Stern, Damodaran: historical returns on stocks, bonds and bills",
    url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histretSP.html",
    readOn: "2026-12-25",
  },
  {
    topic: "Consumer prices, 1927 to 2025",
    title: "Federal Reserve Bank of Minneapolis: Consumer Price Index, 1913 to today",
    url: "https://www.minneapolisfed.org/about-us/monetary-policy/inflation-calculator/consumer-price-index-1913-",
    readOn: "2026-12-25",
  },
] as const;

/** For 1900 to 1927, on top of the ones above. */
export const EARLY_SOURCE = {
  topic: "Stocks, dividends, prices and interest rates, 1900 to 1927",
  title: "Robert Shiller: online data",
  url: "https://shillerdata.com",
  readOn: "2026-12-27",
} as const;

export const HISTORICAL_RETURNS: readonly HistoricalReturn[] = RETURNS.map(([stocks, bonds], index) => ({
  year: 1928 + index,
  stocks: stocks / 100,
  bonds: bonds / 100,
  inflation: CPI[index + 1] / CPI[index] - 1,
}));

/** Every year from 1900 to 2025. The years before 1928 rest on thinner data than the later ones. */
export const MARKET_YEARS: readonly HistoricalReturn[] = [
  ...EARLY.map(([stocks, bonds, inflation], index) => ({
    year: 1900 + index, stocks: stocks / 100, bonds: bonds / 100, inflation: inflation / 100,
  })),
  ...HISTORICAL_RETURNS,
];

/** Ten years in which stocks and bonds both lost to inflation. Only a few starts since 1928 did worse. */
export const BAD_START = { from: 1965, years: 10 } as const;

/** A past year's return after its own inflation, put back on top of the plan's inflation. */
export function inPlanTerms(item: HistoricalReturn, inflation: number): { stocks: number; bonds: number } {
  const convert = (value: number): number => ((1 + value) / (1 + item.inflation)) * (1 + inflation) - 1;
  return { stocks: convert(item.stocks), bonds: convert(item.bonds) };
}
