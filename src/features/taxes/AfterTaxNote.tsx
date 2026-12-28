import type { TaxOwed } from "../../engine";
import { roundCurrency } from "../../ui/charts";
import { moreOrLess } from "./taxes";

/** What "after tax" means wherever the app compares tax moves. The measure itself is engine/afterTax.ts. */
export function AfterTaxNote({ age }: { age: number }) {
  return (
    <>
      After tax means your savings at {age}, less the tax still owed on them. What is left in the 401(k), and the growth in your brokerage account, are taxed as if you took them out in equal parts over the ten years after that, on top of your other income then. Roth money comes out free. Each move is compared with the same plan without it, with leftover money invested in both. <strong>If you leave the brokerage account to heirs,</strong> its growth usually isn't taxed. Moves that keep more of that account are then worth more than shown, and taking gains early is worth less. We suggest a move only when it isn't a loss for heirs either.
    </>
  );
}

/** Says so when a move only pays for someone who spends the brokerage account, or only for their heirs. */
export function InheritedNote({ gain, inherited }: { gain: number; inherited: number }) {
  if (Math.abs(gain - inherited) < 1000 || gain > 0 === inherited > 0) return null;
  return <> If the brokerage account goes to heirs, it is <strong>{moreOrLess(inherited)}</strong> instead.</>;
}

/** What tax would take of the savings that are left, by the same measure. */
export function OwedNote({ owed, age }: { owed: TaxOwed; age: number }) {
  const total = owed.deferred + owed.gains;
  if (total < 500) return <>If you spent these savings yourself over the ten years after {age}, you would owe little or no tax on them.</>;
  const parts = [
    ...(owed.deferred >= 500 ? [`${roundCurrency(owed.deferred)} on the 401(k) and IRA`] : []),
    ...(owed.gains >= 500 ? [`${roundCurrency(owed.gains)} on growth in the brokerage account`] : []),
  ];
  return <>If you spent these savings yourself over the ten years after {age}, tax would take about {roundCurrency(total)}: {parts.join(" and ")}.</>;
}
