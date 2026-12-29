import type { YearlySnapshot } from "../../types";

/** What leaves the household in a year. Money that is saved stays yours, so it isn't part of it. */
export const spentIn = (year: YearlySnapshot): number => year.expenses + year.loanPayments + year.taxes;

/** Premiums that the plan works out itself, after the credit. Part of spending. */
export const healthCost = ({ health }: YearlySnapshot): number => health.premium - health.credit + health.medicare;

/** Everything a year's bills were paid from, without the part of income that was saved. */
export function paidFrom(year: YearlySnapshot) {
  const { cash, taxable, deferred, taxFree } = year.withdrawalsBy;
  const other = year.income - year.socialSecurity;
  return { wages: other, socialSecurity: year.socialSecurity, brokerage: cash + taxable, deferred, taxFree, sale: year.saleProceeds };
}

export interface MoneyPart {
  id: string;
  label: string;
  value: number;
  color: string;
}

/** One year's money: where it came from and where it went. Both sides add up to the same total. */
export function moneyOf(year: YearlySnapshot): { from: MoneyPart[]; to: MoneyPart[] } {
  const paid = paidFrom(year);
  const real = (parts: MoneyPart[]) => parts.filter((part) => part.value > 0.5);
  return {
    from: real([
      { id: "wages", label: "Pay and other income", value: paid.wages, color: "var(--money-work)" },
      { id: "benefits", label: "Social Security", value: paid.socialSecurity, color: "var(--money-benefit)" },
      { id: "sale", label: "Things you sold", value: paid.sale, color: "var(--series-amber)" },
      { id: "brokerage", label: "Cash and brokerage", value: paid.brokerage, color: "var(--money-taxable)" },
      { id: "deferred", label: "401(k) and IRA", value: paid.deferred, color: "var(--money-deferred)" },
      { id: "free", label: "Roth", value: paid.taxFree, color: "var(--money-free)" },
      { id: "short", label: "Missing", value: year.shortfall, color: "var(--danger)" },
    ]),
    to: real([
      { id: "spending", label: "Spending", value: year.expenses - healthCost(year), color: "var(--ink)" },
      { id: "health", label: "Health coverage", value: healthCost(year), color: "var(--series-amber)" },
      { id: "loans", label: "Loan payments", value: year.loanPayments, color: "var(--details)" },
      { id: "purchase", label: "Things you bought", value: year.assetPurchases ?? 0, color: "var(--series-amber)" },
      { id: "tax", label: "Tax", value: year.taxes, color: "var(--loss)" },
      { id: "saved", label: "Saved by your rules", value: year.contributions, color: "var(--money-taxable)" },
      { id: "left", label: "Left over", value: year.leftover, color: "var(--band-inner)" },
    ]),
  };
}

/** The yearly table as a file that a spreadsheet opens, in today's dollars. */
export function yearsAsCsv(years: readonly YearlySnapshot[]): string {
  const columns: [string, (year: YearlySnapshot) => number][] = [
    ["Year", (y) => y.year], ["Age", (y) => y.age], ["Income", (y) => y.income], ["Of which Social Security", (y) => y.socialSecurity],
    ["From savings", (y) => y.withdrawals], ["From sales", (y) => y.saleProceeds], ["Spending", (y) => y.expenses], ["Of which health coverage", healthCost], ["Loan payments", (y) => y.loanPayments], ["Things bought", (y) => y.assetPurchases ?? 0],
    ["Tax", (y) => y.taxes], ["Saved", (y) => y.contributions], ["Left over", (y) => y.leftover], ["Moved to a Roth", (y) => y.converted], ["Not covered", (y) => y.shortfall],
    ["Savings left", (y) => y.savings], ["Everything owned", (y) => y.totalAssets], ["Debt", (y) => y.totalLiabilities],
  ];
  return [columns.map(([name]) => name).join(","), ...years.map((year) => columns.map(([, value]) => Math.round(value(year))).join(","))].join("\r\n");
}
