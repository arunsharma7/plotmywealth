import { useMemo, useState } from "react";
import {
  applyChanges, bestTrial, estateOf, HEIR_TAX_RATE, isAlone, RULES_2027, runProjection, snapshotsToday, successOf, taxOwedAtEnd, tryConversions,
  WASHINGTON_ESTATE, withMoves, WORTH_IT, type Estate, type SimulationResult,
} from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { PlanChanges, PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatCompactCurrency, formatFullCurrency, formatPercent, roundCurrency, TimeChart } from "../../ui/charts";
import { Button, Facts, Lines, Mark, NumberInput, Page, Section, SettingRow, Sources } from "../../ui/components";
import { SourceList } from "../explain/SourceList";
import { outOf100 } from "../home/phrases";
import type { PageId } from "../pages";
import { ACCOUNT_LABELS } from "../plan/labels";
import { planEvents } from "../planEvents";
import { OwedNote } from "../taxes/AfterTaxNote";
import { estateParts, heirSplitParts } from "./parts";

export interface EstateViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  onSettings: (next: PlanSettings) => void;
  onPlan: (next: PlanData) => void;
  onVersion: (changes: PlanChanges) => void;
  onGo?: (page: PageId) => void;
  onSelectYear?: (year: number) => void;
}

const DEFAULT_SHARE = 0.75;

const EMPTY_ESTATE: Estate = {
  deferred: 0, taxFree: 0, taxable: 0, things: 0, debts: 0, total: 0,
  heirTax: 0, heirRate: HEIR_TAX_RATE, federalTax: 0, federalLimit: 0,
  stateTax: 0, stateLimit: null, worth: 0,
};

const lastEstateOf = (plan: PlanData): Estate => {
  const last = snapshotsToday(runProjection(plan), plan.settings).at(-1);
  return last ? estateOf(plan, last) : EMPTY_ESTATE;
};

const SOURCES = [
  ...RULES_2027.sources.slice(0, 1),
  { topic: "Estate tax rate, and passing on what is unused", title: "IRS instructions for Form 706", url: "https://www.irs.gov/instructions/i706", readOn: "2026-12-26" },
  { topic: "Value of things that are inherited", title: "IRS answers on gifts and inheritances", url: "https://www.irs.gov/faqs/interest-dividends-other-types-of-income/gifts-inheritances/gifts-inheritances", readOn: "2026-12-26" },
  { topic: "Time that heirs have for retirement accounts", title: "IRS, Retirement topics: Beneficiary", url: "https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-beneficiary", readOn: "2026-12-26" },
  { topic: "Social Security for a surviving spouse", title: "Social Security Administration, Survivors Benefits", url: "https://www.ssa.gov/pubs/EN-05-10084.pdf", readOn: "2026-12-26" },
  WASHINGTON_ESTATE.source,
];

export function EstateView({ plan, snapshots, simulation, onSettings, onPlan, onVersion, onGo, onSelectYear }: EstateViewProps) {
  const { settings } = plan;
  const estates = useMemo(() => snapshots.map((year) => estateOf(plan, year)), [plan, snapshots]);
  const estate = useMemo(() => estates.at(-1) ?? EMPTY_ESTATE, [estates]);
  const owed = useMemo(() => taxOwedAtEnd(plan), [plan]);
  const parts = estateParts(estate);
  const splitParts = heirSplitParts(estate);
  const estateTax = estate.federalTax + estate.stateTax;
  const heirRateText = formatPercent(estate.heirRate, Number.isInteger(estate.heirRate * 100) ? 0 : 1);
  const stateUnknown = settings.estate?.state === undefined;
  // One Social Security amount stands for both people, so what is left after a death is a guess.
  const oneBenefit = settings.socialSecurityAmount !== undefined && settings.socialSecurityAmount > 0 && !plan.income.some((item) => item.incomeType === "socialSecurity");
  const partsTotal = parts.reduce((sum, part) => sum + part.value, 0);
  const couple = settings.partnerAge !== undefined || settings.filingStatus === "marriedFilingJointly";
  const lowQuarter = simulation.years.at(-1)?.p25;

  const events = useMemo(() => planEvents(plan), [plan]);
  const showYears = snapshots.length > 0 && estates.some((item) => item.total > 500);
  const showSplit = estate.total > 500 && (estate.heirTax >= 1 || estateTax >= 1);
  const conversion = useMemo(() => {
    if (!(estate.total > 500 && onGo)) return null;
    if (settings.conversion) {
      const baselineEstate = lastEstateOf(withMoves(plan, { conversion: undefined }));
      return { active: true as const, gain: estate.worth - baselineEstate.worth };
    }
    if (estate.heirTax <= 500) return null;
    const trials = tryConversions(plan).flatMap((span) => span.trials.map((trial) => ({ ...trial, fromAge: span.fromAge, toAge: span.toAge })));
    const best = bestTrial(trials);
    if (!best || best.gain < WORTH_IT || best.inheritedGain < WORTH_IT) return null;
    const chosen = { amount: best.amount, fromAge: best.fromAge, toAge: best.toAge };
    const gain = lastEstateOf(withMoves(plan, { conversion: chosen })).worth - estate.worth;
    if (gain < WORTH_IT) return null;
    return { active: false as const, gain, ...chosen };
  }, [estate, onGo, plan, settings.conversion]);

  // Living on without a partner
  const from = Math.min(settings.maxAge, Math.max(settings.currentAge, settings.retirementAge ?? 65, 70));
  const [alone, setAlone] = useState({ age: from, spendingShare: DEFAULT_SHARE });
  const test = useMemo(() => (couple && !settings.alone ? [applyChanges(plan, { alone })] : []), [alone, couple, plan, settings.alone]);
  const { results, isRunning } = useSimulations(test, { base: simulation });
  const now = successOf(simulation);
  const then = results[0] ? successOf(results[0]) : null;

  const patchEstate = (updates: NonNullable<PlanSettings["estate"]>) => onSettings({ ...settings, estate: { ...settings.estate, ...updates } });
  const name = (kind: "accounts" | "realAssets", id: string, goesTo: string) => {
    const value = goesTo === "" ? undefined : goesTo;
    onPlan(kind === "accounts"
      ? { ...plan, accounts: plan.accounts.map((item) => (item.id === id ? { ...item, goesTo: value } : item)) }
      : { ...plan, realAssets: plan.realAssets.map((item) => (item.id === id ? { ...item, goesTo: value } : item)) });
  };
  const belongings = [
    ...plan.accounts.map((item) => ({ kind: "accounts" as const, id: item.id, title: item.accountName, meta: ACCOUNT_LABELS[item.accountType], goesTo: item.goesTo })),
    ...plan.realAssets.map((item) => ({
      kind: "realAssets" as const, id: item.id, title: item.name,
      meta: item.purchaseYear > settings.currentYear ? "Planned purchase" : item.assetType === "overseas" ? "Something you own overseas" : "Something you own",
      goesTo: item.goesTo,
    })),
  ];
  const unnamed = belongings.filter((item) => !item.goesTo?.trim()).length;

  return (
    <Page
      advice
      title={estate.total > 500 && estate.worth > 500 && estate.total - estate.worth > 500
        ? <>Heirs keep about <Mark>{formatCompactCurrency(estate.worth)}</Mark> of {formatCompactCurrency(estate.total)} at {settings.maxAge}</>
        : estate.total > 500
          ? <>About <Mark>{formatCompactCurrency(estate.total)}</Mark> is left at {settings.maxAge}</>
          : <>Nothing is left at {settings.maxAge} with average returns</>}
      lead={(
        <>
          {estate.total > 500 && `After the taxes below${stateUnknown ? ", but before any state estate tax," : ""} it is worth about ${roundCurrency(estate.worth)} to the people who inherit. `}
          {lowQuarter !== undefined && `In 1 of 4 scenarios, ${lowQuarter < 500 ? "no savings are left" : `savings end at ${formatCompactCurrency(lowQuarter)} or less`}. `}
          All in today's dollars.
        </>
      )}
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">Good to know</h2>
          <div className="pmw-note"><h3>Forms beat wills</h3><p>A 401(k), an IRA and most life insurance go to the person named on their form, whatever a will says. Check the names after a marriage, a divorce or a birth.</p></div>
          <div className="pmw-note"><h3>Ten years to take it out</h3><p>Most people who inherit a 401(k), an IRA or a Roth have to empty it by the end of the tenth year after. A spouse, a minor child and some others have more time.</p></div>
          <div className="pmw-note"><h3>Not legal advice</h3><p>This page is a planning picture. A will, a trust or a transfer needs a lawyer in your state.</p></div>
        </section>
      )}
    >
      {showSplit && (
        <Section title="What heirs keep vs. what tax takes">
          {splitParts.length > 0 && (
            <>
              <div className="pmw-parts" role="img" aria-label={splitParts.map((part) => `${part.label} ${formatCompactCurrency(part.value)}`).join(", ")}>
                {splitParts.map((part) => <span key={part.id} style={{ flexGrow: part.value, background: part.color }} />)}
              </div>
              <div className="pmw-legend" aria-hidden="true">
                {splitParts.map((part) => (
                  <span key={part.id}><i style={{ background: part.color }} />{part.label} {formatCompactCurrency(part.value)}</span>
                ))}
              </div>
            </>
          )}
          <table className="pmw-data pmw-sums">
            <caption className="pmw-small">At {settings.maxAge}, in today's dollars</caption>
            <tbody>
              <tr>
                <th scope="row">Assets left at {settings.maxAge}{estate.debts > 500 && <> after {formatCompactCurrency(estate.debts)} debts</>}</th>
                <td className="num">{formatFullCurrency(estate.total)}</td>
              </tr>
              {estate.heirTax >= 1 && (
                <tr>
                  <th scope="row">Heirs' income tax on 401(k) and IRA ({heirRateText})</th>
                  <td className="num">−{formatFullCurrency(estate.heirTax)}</td>
                </tr>
              )}
              {estateTax >= 1 && (
                <tr>
                  <th scope="row">Federal & state estate tax</th>
                  <td className="num">−{formatFullCurrency(estateTax)}</td>
                </tr>
              )}
              <tr className="selected">
                <th scope="row">Net to heirs</th>
                <td className="num">{formatFullCurrency(estate.worth)}</td>
              </tr>
            </tbody>
          </table>
        </Section>
      )}

      {conversion && onGo && (conversion.active
        ? (
          <div className="pmw-callout">
            <div>
              {conversion.gain >= 500
                ? <p><strong>Roth conversions are reducing the tax heirs owe.</strong> Compared with no conversions, heirs keep about <strong>{roundCurrency(conversion.gain)}</strong> more after tax.</p>
                : <p><strong>Roth conversions are active in this plan.</strong> They move money from the 401(k) and IRA to a Roth, so less of what is left is taxed when heirs take it out.</p>}
            </div>
            <Button onClick={() => onGo("roth")}>Adjust Roth conversions</Button>
          </div>
        )
        : (
          <div className="pmw-callout">
            <div>
              <p>Converting <strong>{formatFullCurrency(conversion.amount)} a year</strong> from {conversion.fromAge} to {conversion.toAge} could leave heirs about <strong>{roundCurrency(conversion.gain)}</strong> more after paying the conversion tax now.</p>
            </div>
            <Button onClick={() => onGo("roth")}>Try Roth conversions</Button>
          </div>
        ))}

      {partsTotal > 0 && (
        <Section title="What it is made of">
          <div>
            <div className="pmw-parts" role="img" aria-label={parts.map((part) => `${part.label} ${formatCompactCurrency(part.value)}`).join(", ")}>
              {parts.map((part) => <span key={part.id} style={{ flexGrow: part.value, background: part.color }} />)}
            </div>
            <ul className="pmw-parts-list">
              {parts.map((part) => (
                <li key={part.id}>
                  <i style={{ background: part.color }} />
                  <span className="pmw-line-text"><span className="pmw-line-title">{part.label}</span><span className="pmw-line-meta">{part.note}</span></span>
                  <b>{formatCompactCurrency(part.value)}</b>
                </li>
              ))}
              {estate.debts > 500 && (
                <li><i /><span className="pmw-line-text"><span className="pmw-line-title">Less debts</span></span><b>−{formatCompactCurrency(estate.debts)}</b></li>
              )}
            </ul>
          </div>
        </Section>
      )}

      <Facts items={[
        {
          label: "Federal estate tax", value: formatCompactCurrency(estate.federalTax),
          note: `Starts above ${formatCompactCurrency(estate.federalLimit)}`,
        },
        estate.stateLimit === null
          ? { label: "State estate tax", value: stateUnknown ? "Not counted" : "$0", note: stateUnknown ? "Pick your state below" : "Your state has none, you said" }
          : {
            label: "Washington estate tax", value: formatCompactCurrency(estate.stateTax),
            note: `Starts above ${formatCompactCurrency(estate.stateLimit)} by then`,
          },
        { label: "Income tax for heirs", value: formatCompactCurrency(estate.heirTax), note: `${heirRateText} on the 401(k) and IRA` },
        { label: "You can give each year", value: formatFullCurrency(RULES_2027.estate.yearlyGift), note: `to each person${couple ? ", from each of you" : ""}` },
      ]} />

      <div>
        <SettingRow title="State estate tax" note="Some states tax what you leave, from much lower amounts than the federal tax. A few tax the people who inherit. The app only works out Washington's">
          <select
            className="pmw-input" aria-label="State estate tax" value={settings.estate?.state ?? ""}
            onChange={(event) => patchEstate({ state: event.target.value === "WA" || event.target.value === "none" ? event.target.value : undefined })}
          >
            <option value="">Not counted</option>
            <option value="WA">Washington</option>
            <option value="none">My state has none</option>
          </select>
        </SettingRow>
      </div>
      {settings.abroad && <p>You plan to live abroad. Another country may tax what you leave too, and that isn't counted.</p>}

      {estate.total > 500 && <p className="pmw-small"><OwedNote owed={owed} age={settings.maxAge} /> Heirs usually owe nothing on that growth.</p>}

      {showYears && (
        <Section title="What heirs keep over the years">
          <TimeChart
            label={`Net worth and what heirs keep each year to ${settings.maxAge}`}
            points={snapshots}
            events={events}
            height={300}
            onSelect={onSelectYear ? (index) => { const year = snapshots[index]?.year; if (year !== undefined) onSelectYear(year); } : undefined}
            lines={[
              { id: "total", label: "Net worth", color: "var(--series-cobalt)", dash: "6 4", values: estates.map((item) => item.total) },
              { id: "worth", label: "After tax to heirs", color: "var(--series-forest)", values: estates.map((item) => item.worth) },
            ]}
          />
        </Section>
      )}

      <Section title="Who gets what" meta={unnamed === 0 ? "Everything has a name" : `${unnamed} without a name`}>
        <div>
          {belongings.map((item) => (
            <SettingRow key={`${item.kind}-${item.id}`} title={item.title} note={item.meta}>
              <input
                className="pmw-input pmw-input-name" type="text" maxLength={80} placeholder="Not named yet" aria-label={`Who gets ${item.title}`}
                value={item.goesTo ?? ""} onChange={(event) => name(item.kind, item.id, event.target.value)}
              />
            </SettingRow>
          ))}
          {belongings.length === 0 && <p className="pmw-small">Add accounts or things you own to the plan first.</p>}
        </div>
        <p className="pmw-small">These are notes for you. They don't change any account, so also check the forms at your bank and at work.</p>
      </Section>

      {couple && (
        <Section title="If you live on without your partner" meta="The plan follows your age">
          {settings.alone
            ? (
              <div className="pmw-actions">
                <p>Your plan already has you live on alone from {settings.alone.age}.</p>
                <Button onClick={() => onSettings({ ...settings, alone: undefined })}>Take it out of my plan</Button>
              </div>
            )
            : (
              <>
                <p>One Social Security payment stops, their other income ends, and you move to the smaller single tax brackets.</p>
                {oneBenefit && <p className="pmw-small">Your plan has one Social Security amount for both of you, so we keep two thirds of it. That fits one person who worked and a partner on half as much. If you both earned about the same, it would be half. Add each amount under Income for the real one.</p>}
                <div>
                  <SettingRow title="From age">
                    <NumberInput min={settings.currentAge} max={settings.maxAge} value={alone.age} onChange={(age) => age !== undefined && setAlone({ ...alone, age: Math.round(age) })} />
                  </SettingRow>
                  <SettingRow title="Spending after that" note="As a share of today's. One person rarely lives on half">
                    <NumberInput scale={100} suffix="%" min={10} max={100} value={alone.spendingShare} onChange={(spendingShare) => spendingShare !== undefined && setAlone({ ...alone, spendingShare })} />
                  </SettingRow>
                </div>
                <p role="status" className={isRunning ? "pmw-stale" : undefined}>
                  {then === null || now === null
                    ? "Testing"
                    : <>The money then lasts in <strong>{outOf100(then)} of 100</strong> scenarios, against {outOf100(now)} with both of you.</>}
                </p>
                <div className="pmw-actions"><Button onClick={() => onVersion({ alone })}>Save as a version</Button></div>
              </>
            )}
        </Section>
      )}

      <Section title="What this page assumes">
        <div>
          <SettingRow title="Tax rate of your heirs" note="On money they take from a 401(k) or IRA. Most have to empty it within ten years, so a large one can push them into a higher bracket">
            <NumberInput scale={100} suffix="%" min={0} max={60} value={settings.estate?.heirTaxRate ?? HEIR_TAX_RATE} onChange={(heirTaxRate) => patchEstate({ heirTaxRate })} />
          </SettingRow>
        </div>
      </Section>

      <Sources>
        {couple && `The federal limit counts twice for a couple${isAlone(settings, settings.maxAge) ? ", and the part passed on stays at the limit of the year of the first death" : ""}. That needs Form 706 after the first death, within nine months. Families who owe no return can often still file it within five years. `}
        The federal limit is the one for 2027, raised with inflation after that. {estate.stateLimit !== null && "Washington's is the one for deaths from July 2026 on. It doesn't rise, so it shrinks in today's dollars. Property overseas isn't taxed by Washington, but money in a bank there is. "}
        {estate.federalTax > 0 && "Heirs take the federal estate tax on a 401(k) or IRA off their income, so they pay income tax on less."}
      </Sources>
      <SourceList sources={SOURCES} />
      {estate.total <= 500 && <Lines items={[]} empty="Lower spending or a later retirement would leave more. What if shows how much." />}
    </Page>
  );
}
