import { BOND_RETURN, HEIR_TAX_RATE, isTaxDeferred } from "../../engine";
import type { LifeAbroad, PlanData } from "../../types";
import { roundCurrency } from "../../ui/charts";

const formatPercent = (share: number): string => `${Number((share * 100).toFixed(2))}%`;

function abroadCover(abroad: LifeAbroad, homePrice: number): string {
  const before = abroad.healthCost ?? homePrice;
  return `${before > 0 ? `${roundCurrency(before)} a year each before 65` : "None before 65"}, ${abroad.healthFrom65 ? `${roundCurrency(abroad.healthFrom65)} from 65` : "none from 65"}, with no US credit`;
}

/** What the plan takes for granted, in words, for the last page of a report. */
export function assumptionLines({ settings, income, expenses, realAssets, accounts }: PlanData): [label: string, value: string][] {
  const { conversion, harvest, drawMix, health, abroad, alone } = settings;
  const order = settings.withdrawalStrategy === "proportional" ? "From all accounts at once"
    : settings.drawOrder === "deferredFirst" ? "Cash, 401(k), brokerage, Roth" : "Cash, brokerage, 401(k), Roth";
  const span = (from: number, to: number): string => (from === to ? `at ${from}` : `from ${from} to ${to}`);
  const estate = settings.estate ?? {};
  const lines: [string, string | null][] = [
    ["A scenario lasts when", settings.failWhen === "mustHaves" ? "Every must-have bill is paid in every year. Extras go unpaid first, and that isn't a miss" : "Every bill is paid in every year"],
    ["Extras can shrink", expenses.some((item) => item.canShrink) ? "By a fifth, in retirement years when savings are more than 20% below what the plan expects" : null],
    ["Selling the home", settings.sellHouseIfNeeded && realAssets.some((item) => item.assetType === "house") ? "Only when the savings run out" : null],
    ["Prices rise", `${formatPercent(settings.inflationRate)} a year`],
    ["Stocks", `${formatPercent(settings.stockAllocation)} of savings, growing ${formatPercent(settings.expectedReturn ?? 0.07)} a year, compounded`],
    ["Bonds", `${formatPercent(settings.bondAllocation)} of savings, growing ${formatPercent(BOND_RETURN)} a year, compounded`],
    ["Fees", settings.feeRate ? `${formatPercent(settings.feeRate)} a year` : "None"],
    ["Tax return", settings.filingStatus === "single" ? "Single" : `Married, jointly${alone ? `, and single from ${alone.age}` : ""}`],
    ["State income tax", settings.stateTaxRate ? `${formatPercent(settings.stateTaxRate)}, one flat rate` : "Not counted"],
    ["Savings are used", order],
    ["Money left over", settings.surplus === "brokerage" ? "Is invested" : "Stays in cash"],
    ["Social Security", income.some((item) => item.incomeType === "socialSecurity") ? "From the income lines"
      : settings.socialSecurityAmount ? `${roundCurrency(settings.socialSecurityAmount)} a year from ${settings.socialSecurityStartAge ?? 67}` : "None"],
    ["Social Security after 2034", settings.lowerSocialSecurity ? "Cut to what the trustees expect" : "Paid in full"],
    ["Bad start", settings.badStart ? "The first ten years of retirement repeat 1965 to 1974" : null],
    ["Spending follows savings", settings.spendShare === undefined ? null : `${formatPercent(settings.spendShare)} of savings a year`],
    ["Roth conversions", conversion ? `${roundCurrency(conversion.amount)} a year ${span(conversion.fromAge, conversion.toAge)}` : null],
    ["Gains taken early", harvest ? `At the 0% rate, ${span(harvest.fromAge, harvest.toAge)}` : null],
    ["From the 401(k) first", drawMix ? `${roundCurrency(drawMix.amount)} a year from ${drawMix.fromAge}` : null],
    ["Health coverage before 65", health?.premium ? `${roundCurrency(health.premium)} a year each, before the tax credit` : null],
    ["Medicare premiums", health?.medicare ? "Added from 65, by income" : null],
    ["Life abroad", abroad ? `${abroad.country || "Another country"} from ${abroad.fromAge}, costs at ${formatPercent(abroad.livingCost)}, ${formatPercent(abroad.extraTax)} extra tax` : null],
    ["Health coverage abroad", abroad ? abroadCover(abroad, health?.premium ?? 0) : null],
    ["Living alone", alone ? `From ${alone.age}, on ${formatPercent(alone.spendingShare)} of the spending` : null],
    ["Heirs' tax rate", accounts.some(isTaxDeferred) ? `${formatPercent(estate.heirTaxRate ?? HEIR_TAX_RATE)} on a 401(k) or IRA` : null],
    ["State estate tax", estate.state === "WA" ? "Washington" : estate.state === "none" ? "None" : "Not counted"],
  ];
  return lines.filter((line): line is [string, string] => line[1] !== null);
}
