import { REAL_MARKETS } from "../edition";
import { DEFAULT_RUNS, FULL_RUNS, HISTORICAL_RETURNS, MARKET_YEARS, OPENING_RULES, type OpeningId } from "../engine";
import { formatPercent } from "../ui/charts";

/** The real years behind the pages: their first and last, and how many. */
export const HISTORY = REAL_MARKETS ? MARKET_YEARS : HISTORICAL_RETURNS;
export const FIRST_YEAR = HISTORY[0].year;
export const LAST_YEAR = HISTORY[HISTORY.length - 1].year;

/** How many futures the plan itself meets, for the pages. */
export const FUTURES = (REAL_MARKETS ? FULL_RUNS : DEFAULT_RUNS).toLocaleString("en-US");

/** What a plan is tested against, for the middle of a sentence. */
export const TESTED_AGAINST = REAL_MARKETS ? `${FUTURES} futures built from real markets since ${FIRST_YEAR}` : `${FUTURES} simulated markets`;

const { highInflation, crash, crashYears, slump, bull } = OPENING_RULES;
const whole = (value: number): string => formatPercent(value, 0);

/** The four ways retirement can begin, in words. The rules are tried in the order inflation, slump, bull. */
export const OPENING_WORDS: Record<OpeningId, { name: string; within: string; rule: string }> = {
  bull: { name: "Long bull", within: "a long bull", rule: `A mix of 60% stocks and 40% bonds grows ${whole(bull)} a year or more` },
  ordinary: { name: "Ordinary", within: "an ordinary start", rule: "Everything else" },
  slump: {
    name: "Crash or slump", within: "a crash or slump",
    rule: `Stocks fall ${whole(crash)} or more within ${crashYears} years, or the mix grows ${whole(slump)} a year or less`,
  },
  inflation: { name: "High inflation", within: "high inflation", rule: `Prices rise ${whole(highInflation)} a year or more on average` },
};

/** Goes with everything that rests on the years before 1928. */
export const DATA_NOTE = "Inflation before 1913 comes from historical price indices that are known to jump around. From 1913 on it is the modern consumer price index.";
export const DATA_CREDIT = "Historical data from Robert Shiller's database and Aswath Damodaran, NYU Stern. Bond returns before 1928 are worked out from long-term interest rates.";
