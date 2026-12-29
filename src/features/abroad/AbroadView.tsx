import { useMemo } from "react";
import { abroadCost, successOf, type SimulationResult } from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { LifeAbroad, PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatPercent, roundCurrency } from "../../ui/charts";
import { Facts, Mark, NumberInput, Page, Section, SettingRow, Switch } from "../../ui/components";
import { SourceList } from "../explain/SourceList";
import { outOf100 } from "../home/phrases";
import { inMoneyOf } from "./money";

const SOURCES = [
  { topic: "US tax while you live abroad", title: "IRS, US citizens and residents abroad", url: "https://www.irs.gov/individuals/international-taxpayers/us-citizens-and-resident-aliens-abroad", readOn: "2026-12-26" },
  { topic: "Marketplace coverage needs a home in the US", title: "HealthCare.gov, who can use the Marketplace", url: "https://www.healthcare.gov/quick-guide/eligibility/", readOn: "2026-12-26" },
  { topic: "Pay earned abroad, 2027", title: "IRS Revenue Procedure 2026-35, section 3.41", url: "https://www.irs.gov/pub/irs-drop/rp-26-35.pdf", readOn: "2026-12-26" },
  { topic: "Social Security outside the US", title: "Social Security Administration, Your Payments While You Are Outside the United States", url: "https://www.ssa.gov/pubs/EN-05-10137.pdf", readOn: "2026-12-26" },
  { topic: "Medicare outside the US", title: "Medicare.gov, coverage outside the United States", url: "https://www.medicare.gov/publications/11037-medicare-coverage-outside-the-united-states.pdf", readOn: "2026-12-26" },
];

export function AbroadView({ plan, snapshots, simulation, onChange }: {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  onChange: (next: PlanSettings) => void;
}) {
  const { settings } = plan;
  const { abroad } = settings;
  const patch = (updates: Partial<LifeAbroad>) => abroad && onChange({ ...settings, abroad: { ...abroad, ...updates } });
  const stay = useMemo(() => (abroad ? [{ ...plan, settings: { ...settings, abroad: undefined } }] : []), [abroad, plan, settings]);
  const { results, isRunning } = useSimulations(stay, { base: simulation });
  const score = (result: SimulationResult | undefined): string => {
    const success = result ? successOf(result) : null;
    return success === null ? "…" : `${outOf100(success)} of 100`;
  };
  const away = abroad ? snapshots.filter((year) => year.age >= abroad.fromAge) : [];
  const first = away.at(0);
  const yearly = (pick: (year: YearlySnapshot) => number): number => away.reduce((sum, year) => sum + pick(year), 0) / Math.max(1, away.length);
  const place = abroad?.country.trim() || "another country";
  const retirementAge = settings.retirementAge ?? 65;
  // The youngest person that the plan follows decides whether anyone there is still too young for Medicare.
  const youngest = abroad ? abroad.fromAge + Math.min(0, (settings.partnerAge ?? settings.currentAge) - settings.currentAge) : 65;
  const before65 = youngest < 65 && settings.maxAge >= retirementAge;
  const homePrice = settings.health?.premium ?? 0;
  const healthCost = abroad?.healthCost ?? homePrice;
  const hasCover = away.some((year) => year.health.premium > 0.5);
  // Years without a price for cover would read as free care.
  const uncovered = [
    ...(before65 && healthCost <= 0 ? ["before 65"] : []),
    ...(settings.maxAge >= 65 && !abroad?.healthFrom65 ? ["from 65"] : []),
  ];
  const ends = [
    ...(homePrice > 0 && before65 ? ["the US credit for health coverage"] : []),
    ...(settings.stateTaxRate && !abroad?.keepsStateTax ? ["state tax"] : []),
  ];
  const percent = (value: number, onValue: (value: number) => void, min: number, max: number) => (
    <NumberInput scale={100} suffix="%" min={min} max={max} value={value} onChange={(next) => next !== undefined && onValue(next)} />
  );

  return (
    <Page
      advice
      title={abroad ? <>From {abroad.fromAge} you live in <Mark>{place}</Mark></> : "Try part of your life in another country"}
      lead="Set when you go, what living there costs and what tax you expect. The rest of the plan follows."
    >
      <Switch
        label="Move abroad"
        description={abroad ? "Every page counts it. Turning it off forgets the figures below, and Undo brings them back." : `It starts with today's costs, your US price for health coverage and no extra tax. ${homePrice > 0 || settings.stateTaxRate ? "The US credit for health coverage and your state tax end at once." : "Nothing changes until you fill it in."}`}
        checked={abroad !== undefined}
        onChange={(on) => onChange({
          ...settings,
          abroad: on ? { country: "", fromAge: Math.min(settings.maxAge, Math.max(settings.currentAge, settings.retirementAge ?? 65)), livingCost: 1, extraTax: 0 } : undefined,
        })}
      />

      {abroad && first && (
        <>
          <div className={isRunning ? "pmw-stale" : undefined}>
            <Facts items={[
              { label: "The money lasts in", value: score(simulation), note: `${score(results[0])} if you stay` },
              {
                label: "Spending, first year there", value: roundCurrency(first.expenses + first.loanPayments),
                note: inMoneyOf(abroad, first.expenses + first.loanPayments) ?? "in today's dollars",
              },
              { label: "Tax there, on average", value: roundCurrency(yearly((year) => year.taxParts.abroad)), note: `a year, on top of ${roundCurrency(yearly((year) => year.taxes - year.taxParts.abroad))} in the US` },
              {
                label: "Health coverage there", value: hasCover ? roundCurrency(yearly((year) => year.health.premium)) : "None yet",
                note: hasCover ? "a year on average, included in spending" : "Fill in its cost below",
              },
            ]} />
          </div>
          {ends.length > 0 && <p>With the move, {ends.join(" and ")} {ends.length > 1 ? "end" : "ends"}. That can move the answer before you change any figure.</p>}
          {uncovered.length > 0 && (
            <div className="pmw-alert" role="note">The plan has no cost for health coverage abroad {uncovered.join(" and ")}, so the answer may look better than it is.</div>
          )}
          <Section title="Your figures">
            <div>
              <SettingRow title="Country">
                <input className="pmw-input" type="text" maxLength={40} value={abroad.country} onChange={(event) => patch({ country: event.target.value })} />
              </SettingRow>
              <SettingRow title="From age" note={`In ${settings.currentYear + abroad.fromAge - settings.currentAge}`}>
                <NumberInput min={settings.currentAge} max={settings.maxAge} value={abroad.fromAge} onChange={(age) => age !== undefined && patch({ fromAge: Math.round(age) })} />
              </SettingRow>
              <SettingRow title="Living costs there" note="As a share of what the plan spends here. Loans stay as they are">
                {percent(abroad.livingCost, (livingCost) => patch({ livingCost }), 1, 500)}
              </SettingRow>
              {before65 && (
                <SettingRow title="Health coverage there before 65, a year each" note={`At ${Math.max(retirementAge, settings.currentAge)}, when work ends. It rises with age like in the US${abroad.healthCost === undefined && homePrice > 0 ? ". This is your full US price until you change it" : ""}`}>
                  <NumberInput prefix="$" min={0} max={200_000} value={healthCost} onChange={(next) => patch({ healthCost: next })} />
                </SettingRow>
              )}
              <SettingRow title="Health coverage there from 65, a year each" note={`Medicare usually doesn't pay abroad${settings.health?.medicare ? ". The plan goes on charging your Medicare premiums" : ""}`}>
                <NumberInput prefix="$" min={0} max={200_000} value={abroad.healthFrom65 ?? 0} onChange={(next) => patch({ healthFrom65: next || undefined })} />
              </SettingRow>
              <SettingRow title="Extra tax there" note="On all income, on top of US tax and after any credit for it. Your own estimate">
                {percent(abroad.extraTax, (extraTax) => patch({ extraTax }), 0, 80)}
              </SettingRow>
              <SettingRow title="The dollar changes by, each year" note={`Against the money there. Try −1% for a dollar that weakens: ${roundCurrency(1000 * abroadCost({ ...abroad, livingCost: 1, dollarChange: -0.01 }, 20))} would then buy in 20 years what $1,000 buys now`}>
                {percent(abroad.dollarChange ?? 0, (dollarChange) => patch({ dollarChange: dollarChange === 0 ? undefined : dollarChange }), -10, 10)}
              </SettingRow>
              <SettingRow title="Money there" note="Three letters, such as EUR. Only used to show amounts">
                <input
                  className="pmw-input" type="text" maxLength={3} value={abroad.currency ?? ""}
                  onChange={(event) => patch({ currency: event.target.value.replace(/[^a-z]/gi, "").toUpperCase() || undefined })}
                />
              </SettingRow>
              {abroad.currency && (
                <SettingRow title={`One ${abroad.currency} costs`} note="In dollars, today">
                  <NumberInput prefix="$" min={0} max={10_000} value={abroad.rate} onChange={(rate) => patch({ rate })} />
                </SettingRow>
              )}
              <Switch
                label="My state goes on taxing me"
                description={settings.stateTaxRate
                  ? `Your ${formatPercent(settings.stateTaxRate)} state tax ends when you move. Turn this on if you keep your home or ties there.`
                  : "The plan has no state tax, so this changes nothing."}
                checked={abroad.keepsStateTax ?? false}
                disabled={!settings.stateTaxRate}
                onChange={(on) => patch({ keepsStateTax: on || undefined })}
              />
            </div>
          </Section>
        </>
      )}

      <Section title="What it leaves out">
        <p>
          The app has no tax tables for other countries, no tax treaties and no foreign tax credits. If you work there, the US lets you leave out up to $137,300 of pay in 2027, and an agreement between the countries can remove US payroll tax. The plan counts neither, so its US tax on pay is too high. It doesn't cover the reports that foreign accounts need.
          Another country may tax a Roth, which the US doesn't. Ask an adviser who works in both countries before you act on this one.
        </p>
        <p className="pmw-small">
          US citizens and green card holders are taxed on income from everywhere, wherever they live, so US tax goes on. Coverage from the health Marketplace ends when you move, and Medicare usually doesn't pay for care abroad.
          US citizens can usually get Social Security abroad. It can't be sent to Cuba or North Korea, and usually not to some countries of the former Soviet Union. For many people who aren't citizens it stops after six months away.
        </p>
      </Section>
      <SourceList sources={SOURCES} />
    </Page>
  );
}
