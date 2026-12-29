import { useMemo, useState } from "react";
import { bestTrial, conversionSpans, gainOf, inheritedGainOf, isTaxDeferred, outcomeOf, tryConversions, withMoves, WORTH_IT } from "../../engine";
import type { PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatFullCurrency, roundCurrency, SwingBars } from "../../ui/charts";
import { type Column, DataTable, Mark, NumberInput, Page, Section, SettingRow, Sources } from "../../ui/components";
import type { PageId } from "../pages";
import { MoveActions, type MoveHandlers } from "./MoveActions";
import { moreOrLess, signed } from "./taxes";
import { TaxTabs } from "./TaxTabs";
import { AfterTaxNote, InheritedNote } from "./AfterTaxNote";

type Conversion = NonNullable<PlanSettings["conversion"]>;

const same = (a: Conversion | undefined, b: Conversion): boolean => a !== undefined && a.amount === b.amount && a.fromAge === b.fromAge && a.toAge === b.toAge;

export function RothView({ plan, onGo, onUse, onVersion }: MoveHandlers & { plan: PlanData; onGo: (page: PageId) => void }) {
  const { settings } = plan;
  const windows = useMemo(() => tryConversions(plan), [plan]);
  const best = useMemo(() => {
    const all = windows.flatMap((span) => span.trials.map((trial) => ({ ...trial, fromAge: span.fromAge, toAge: span.toAge })));
    return bestTrial(all);
  }, [windows]);
  const [own, setOwn] = useState<Conversion | null>(null);
  const span = conversionSpans(plan).at(-1);
  const { amount, fromAge, toAge }: Conversion = own ?? settings.conversion
    ?? (best ? { amount: best.amount, fromAge: best.fromAge, toAge: best.toAge } : { amount: 10_000, fromAge: span?.fromAge ?? settings.currentAge, toAge: span?.toAge ?? settings.maxAge });

  const tried = useMemo(() => ({ amount, fromAge, toAge }), [amount, fromAge, toAge]);
  const { before, after } = useMemo(() => ({
    before: outcomeOf(withMoves(plan, { conversion: undefined })),
    after: outcomeOf(withMoves(plan, { conversion: tried })),
  }), [plan, tried]);
  const gain = gainOf(after, before);
  const inherited = inheritedGainOf(after, before);
  const ranOut = before.short > 1 && before.worth < 1000 && after.worth < 1000;
  const hasDeferred = plan.accounts.some((account) => isTaxDeferred(account));

  const converting = after.years.filter((year) => year.converted > 0.5);
  const rows = converting.slice(0, 5).map((year, index) => ({
    year, tax: year.taxes - (before.years.find((item) => item.year === year.year)?.taxes ?? 0),
    moved: converting.slice(0, index + 1).reduce((sum, item) => sum + item.converted, 0),
  }));
  type Row = { year: YearlySnapshot; tax: number; moved: number };
  const columns: Column<Row>[] = [
    { id: "age", label: "Age", value: (row) => row.year.age },
    { id: "year", label: "Year", number: true, wide: true, value: (row) => row.year.year },
    { id: "convert", label: "Convert", number: true, value: (row) => formatFullCurrency(row.year.converted) },
    { id: "tax", label: "Extra tax", number: true, value: (row) => formatFullCurrency(row.tax) },
    { id: "moved", label: "Moved so far", number: true, value: (row) => formatFullCurrency(row.moved) },
  ];

  const title = !hasDeferred || windows.length === 0
    ? "There is nothing to convert in this plan"
    : best && best.gain >= WORTH_IT
      ? <>Converting <Mark>{formatFullCurrency(best.amount)} a year from {best.fromAge} to {best.toAge}</Mark> leaves you better off</>
      : <>Converting to a Roth <Mark>doesn't pay</Mark> in this plan</>;

  return (
    <Page
      advice
      title={title}
      lead={windows.length === 0
        ? "A conversion moves money from a 401(k) or IRA to a Roth. You pay tax on it that year, and it grows free of tax after that."
        : best && best.gain >= WORTH_IT
          ? ranOut ? `The plan runs out of money either way. With this move it pays about ${roundCurrency(best.gain)} more of your bills.`
            : `By ${settings.maxAge} you have about ${roundCurrency(best.gain)} more, after the tax that is still owed on your savings.`
          : "No amount we tried is clearly better, both for you and for people who inherit your brokerage account. The tax you'd pay now is about what you'd save later, or more."}
      tabs={<TaxTabs active="roth" onGo={onGo} />}
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">Good to know</h2>
          <div className="pmw-note"><h3>Pay the tax from the brokerage</h3><p>The plan pays it from the first savings in your order. Paying it from the 401(k) itself before 59½ would add a penalty, and the plan counts that.</p></div>
          <div className="pmw-note"><h3>It raises your income that year</h3><p>That can shrink the health credit before 65, and Medicare premiums two years later. Both count here once they're in your plan under Health coverage.</p></div>
          <div className="pmw-note"><h3>Before 59½</h3><p>What you paid into a Roth can come out at any age. Converted money can after five years. Growth before then costs tax and a penalty, and the plan counts that.</p></div>
          <div className="pmw-note"><h3>Not counted</h3><p>A Roth has to be open for five years before its growth is free of tax, also after 59½.</p></div>
        </section>
      )}
    >
      {windows.map((item) => (
        <Section key={item.fromAge} title={`Every year from ${item.fromAge} to ${item.toAge}`} meta={item.toAge < 65 ? "Before Medicare" : "Before required withdrawals"}>
          <SwingBars
            label={`What you gain or lose by ${settings.maxAge}, for each yearly amount`}
            selected={tried.fromAge === item.fromAge && tried.toAge === item.toAge ? String(tried.amount) : null}
            onSelect={(id) => setOwn({ amount: Number(id), fromAge: item.fromAge, toAge: item.toAge })}
            bars={item.trials.map((trial) => ({ id: String(trial.amount), label: formatFullCurrency(trial.amount), value: trial.gain, text: signed(trial.gain) }))}
          />
        </Section>
      ))}

      {windows.length > 0 && (
        <section className="pmw-callout pmw-try">
          <h2 className="pmw-h2">Try your own</h2>
          <div>
            <SettingRow title="Convert each year" note="In today's dollars">
              <NumberInput prefix="$" min={0} max={10_000_000} value={tried.amount} onChange={(next) => setOwn({ ...tried, amount: next ?? 0 })} />
            </SettingRow>
            <SettingRow title="From age">
              <NumberInput min={settings.currentAge} max={settings.maxAge} value={tried.fromAge} onChange={(age) => {
                const next = Math.round(age ?? tried.fromAge);
                setOwn({ ...tried, fromAge: next, toAge: Math.max(next, tried.toAge) });
              }} />
            </SettingRow>
            <SettingRow title="To age">
              <NumberInput min={tried.fromAge} max={settings.maxAge} value={tried.toAge} onChange={(age) => setOwn({ ...tried, toAge: Math.round(age ?? tried.toAge) })} />
            </SettingRow>
          </div>
          <p role="status">
            Against no conversions, that leaves <strong>{moreOrLess(gain)}</strong> after tax at {settings.maxAge}, and makes <strong>{moreOrLess(after.tax - before.tax)}</strong> in tax over your life.
            <InheritedNote gain={gain} inherited={inherited} />
          </p>
          <MoveActions
            moves={{ conversion: tried }} active={same(settings.conversion, tried)} remove={settings.conversion ? { conversion: undefined } : null}
            onUse={(moves) => { setOwn(null); onUse(moves); }} onVersion={onVersion}
          />
        </section>
      )}

      {rows.length > 0 && (
        <Section title="The first years">
          <DataTable caption="The first years of converting" columns={columns} rows={rows} rowKey={(row) => row.year.year} />
        </Section>
      )}

      <Sources>
        <AfterTaxNote age={settings.maxAge} /> In this plan the tax takes {Math.round(before.rateOnRest * 100)}% of the 401(k) that is left without conversions, and {Math.round(after.rateOnRest * 100)}% with the ones above. Worked out with average returns and the 2027 federal rules.
      </Sources>
    </Page>
  );
}
