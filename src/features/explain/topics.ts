export type ExplainTopic = "success" | "savings" | "retirement-spending" | "lifetime-tax" | "todays-dollars" | "market-history" | "openings";

export const EXPLAIN_TITLES: Record<ExplainTopic, string> = {
  success: "How the test works",
  savings: "What counts as savings",
  "retirement-spending": "Retirement spending",
  "lifetime-tax": "Tax over your life",
  "todays-dollars": "Today's dollars",
  "market-history": "Where the history comes from",
  openings: "How retirement can begin",
};
