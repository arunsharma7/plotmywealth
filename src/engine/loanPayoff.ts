import type { Liability, PlanData, PlanSettings } from "../types";
import { loansOn } from "./homeSale";

export interface LoanPayoffEstimate {
  status: "paidOff" | "amortizes" | "grows" | "sold";
  year?: number;
}

export interface LoanPayoffOptions {
  maxYears?: number;
  /** Year a linked asset is sold. The loans on it are paid at the start of that year. */
  sellYear?: number;
}

type PayoffLoan = Pick<Liability, "currentBalance" | "interestRate" | "monthlyPayment" | "payoffYear" | "isPaidOff"> & Pick<Partial<Liability>, "id">;

type PayoffPlan = Pick<PlanData, "realAssets" | "liabilities">;

/** The first year an asset that carries this loan is sold, following `loansOn` in homeSale.ts. */
export function linkedSellYear(loan: { id?: string }, plan: PayoffPlan): number | undefined {
  if (!loan.id) return undefined;
  let earliest: number | undefined;
  for (const asset of plan.realAssets) {
    // A sale year before the purchase year never happens: runProjection skips an asset it does not own yet.
    if (asset.sellYear === undefined || asset.sellYear < asset.purchaseYear) continue;
    if (!loansOn(asset, plan as PlanData).some((item) => item.id === loan.id)) continue;
    if (earliest === undefined || asset.sellYear < earliest) earliest = asset.sellYear;
  }
  return earliest;
}

/**
 * Walks a loan forward with the same monthly steps as `payLoans` in projection.ts,
 * without touching any other part of the plan.
 */
export function estimateLoanPayoff(loan: PayoffLoan, currentYear: number, options: number | LoanPayoffOptions = 100): LoanPayoffEstimate {
  const maxYears = typeof options === "number" ? options : options.maxYears ?? 100;
  const sellYear = typeof options === "number" ? undefined : options.sellYear;
  if (loan.isPaidOff || loan.currentBalance <= 0) return { status: "paidOff" };

  let balance = loan.currentBalance;
  for (let offset = 0; offset < maxYears; offset++) {
    const year = currentYear + offset;
    // Sales run before payLoans in projection.ts, so the loan is cleared at the start of the year.
    // A sellYear already past never happens in a projection that starts today, so it cannot pay the loan off.
    if (sellYear !== undefined && sellYear >= currentYear && year >= sellYear) return { status: "sold", year: sellYear };
    for (let month = 0; month < 12 && balance > 0; month++) {
      const monthInterest = balance * (loan.interestRate / 12);
      const payment = Math.min(balance + monthInterest, Math.max(0, loan.monthlyPayment));
      balance += monthInterest - payment;
    }
    if (loan.payoffYear && year >= loan.payoffYear) balance = 0;
    if (balance <= 1e-9) return { status: "amortizes", year };
  }
  return { status: "grows" };
}

/** A short line about when a loan ends, or why it never does, for list rows. */
export function loanPayoffSummary(
  loan: PayoffLoan,
  settings: Pick<PlanSettings, "currentYear" | "currentAge">,
  plan?: PayoffPlan,
): string | null {
  const sellYear = plan ? linkedSellYear(loan, plan) : undefined;
  const estimate = estimateLoanPayoff(loan, settings.currentYear, { sellYear });
  if (estimate.status === "sold" && estimate.year !== undefined) {
    const age = settings.currentAge + (estimate.year - settings.currentYear);
    return `Paid off when sold at age ${age} (${estimate.year})`;
  }
  if (estimate.status === "amortizes" && estimate.year !== undefined) {
    const age = settings.currentAge + (estimate.year - settings.currentYear);
    return `Paid off at age ${age} (${estimate.year})`;
  }
  if (estimate.status === "grows") {
    if (loan.monthlyPayment <= 0) return "No monthly payment";
    if (loan.monthlyPayment <= (loan.currentBalance * loan.interestRate) / 12) return "Payment doesn't cover interest";
    return null;
  }
  return null;
}
