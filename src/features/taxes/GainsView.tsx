import { useMemo, useState } from "react";
import { gainOf, gainsRoom, harvestSpan, inheritedGainOf, isTaxableAccount, outcomeOf, RULES_2027, runProjection, todayFactor, withMoves, WORTH_IT } from "../../engine";
import type { PlanData, PlanSettings } from "../../types";
import { formatFullCurrency, roundCurrency } from "../../ui/charts";
import { type Column, DataTable, Mark, NumberInput, Page, Section, SettingRow, Sources } from "../../ui/components";
import type { PageId } from "../pages";
import { MoveActions, type MoveHandlers } from "./MoveActions";
import { moreOrLess } from "./taxes";
import { TaxTabs } from "./TaxTabs";
import { AfterTaxNote, InheritedNote } from "./AfterTaxNote";

type Harvest = NonNullable<PlanSettings["harvest"]>;
interface RoomYear { age: number; year: number; planned: number; room: number; credit: boolean }

export function GainsView({ plan, onGo, onUse, onVersion }: MoveHandlers & { plan: PlanData; onGo: (page: PageId) => void }) {
  const { settings } = plan;
  const { alone } = settings;
  const span = useMemo(() => harvestSpan(plan), [plan]);
  const [own, setOwn] = useState<Harvest | null>(null);
  const tried = own ?? settings.harvest ?? span ?? { fromAge: settings.currentAge, toAge: settings.maxAge };
  const hasAccount = plan.accounts.some(isTaxableAccount) || settings.surplus === "brokerage";

  const { gain, inherited, taken, rows } = useMemo(() => {
    const without = withMoves(plan, { harvest: undefined });
    const before = outcomeOf(without);
    const after = outcomeOf(withMoves(plan, { harvest: { fromAge: tried.fromAge, toAge: tried.toAge } }));
    const list: RoomYear[] = runProjection(without)
      .filter((year) => year.age >= tried.fromAge && year.age <= tried.toAge)
      .map((year) => {
        const factor = todayFactor(settings, year.year);
        return { age: year.age, year: year.year, planned: year.realizedGains * factor, room: gainsRoom(plan, year) * factor, credit: year.health.credit > 0 };
      });
    return { gain: gainOf(after, before), inherited: inheritedGainOf(after, before), taken: after.years.reduce((sum, year) => sum + year.harvested, 0), rows: list };
  }, [plan, settings, tried.fromAge, tried.toAge]);

  const room = rows.reduce((sum, row) => sum + row.room, 0);
  const helps = gain >= WORTH_IT && inherited >= 0;
  const columns: Column<RoomYear>[] = [
    { id: "age", label: "Age", value: (row) => row.age },
    { id: "year", label: "Year", number: true, wide: true, value: (row) => row.year },
    { id: "planned", label: "Gains in your plan", number: true, value: (row) => formatFullCurrency(row.planned) },
    { id: "room", label: "More at 0%", number: true, value: (row) => (row.room > 1 ? formatFullCurrency(row.room) : "None") },
  ];

  return (
    <Page
      advice
      title={!hasAccount
        ? "This plan has no brokerage account"
        : span === null && !settings.harvest
          ? "There is no room at the 0% rate in this plan"
          : helps
            ? <>Taking gains early, at the 0% rate, <Mark>leaves you better off</Mark></>
            : <>You have room at the 0% rate, but <Mark>{gain >= WORTH_IT ? "it could cost your heirs" : "it changes little"}</Mark></>}
      lead={`Federal tax on long-term gains is 0% while taxable income stays under ${formatFullCurrency(RULES_2027.gains[settings.filingStatus][0])}. In such a year you can sell, buy back at once, and owe less later.${alone !== undefined && settings.filingStatus === "marriedFilingJointly" ? ` From ${alone.age}, when you live on alone, the limit is ${formatFullCurrency(RULES_2027.gains.single[0])}.` : ""}`}
      tabs={<TaxTabs active="gains" onGo={onGo} />}
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">Not always free</h2>
          <div className="pmw-note"><p>Extra gains raise your income. That can mean state tax, a smaller health credit before 65, and more tax on Social Security. The result here counts all of them.</p></div>
          <div className="pmw-note"><h3>Heirs</h3><p>Someone who inherits a brokerage account usually starts from its value on that day. If you plan to leave it, taking gains early saves them nothing, and it can cost them: the extra income can mean state tax, a smaller health credit or more tax on Social Security. We only suggest it when it isn't a loss for them.</p></div>
        </section>
      )}
    >
      {hasAccount && (
        <>
          <section className="pmw-callout pmw-try">
            <h2 className="pmw-h2">Use up the 0% rate every year</h2>
            <div>
              <SettingRow title="From age"><NumberInput min={settings.currentAge} max={settings.maxAge} value={tried.fromAge} onChange={(age) => setOwn({ ...tried, fromAge: Math.round(age ?? tried.fromAge) })} /></SettingRow>
              <SettingRow title="To age"><NumberInput min={settings.currentAge} max={settings.maxAge} value={tried.toAge} onChange={(age) => setOwn({ ...tried, toAge: Math.round(age ?? tried.toAge) })} /></SettingRow>
            </div>
            <p role="status">
              That takes about {roundCurrency(taken)} of gains early, and leaves <strong>{moreOrLess(gain)}</strong> after tax at {settings.maxAge}.<InheritedNote gain={gain} inherited={inherited} />
            </p>
            <MoveActions
              moves={{ harvest: tried }}
              active={settings.harvest?.fromAge === tried.fromAge && settings.harvest.toAge === tried.toAge}
              remove={settings.harvest ? { harvest: undefined } : null}
              onUse={(moves) => { setOwn(null); onUse(moves); }} onVersion={onVersion}
            />
          </section>
          {room > 1 && (
            <Section title="Room in each year" meta="Before taking any early, in today's dollars">
              <DataTable caption="Room at the 0% rate in each year" columns={columns} rows={rows} rowKey={(row) => row.year} />
            </Section>
          )}
        </>
      )}
      <Sources>
        <AfterTaxNote age={settings.maxAge} /> Limits for 2027 from IRS Revenue Procedure 2026-35, raised with inflation after that. While you get a health credit, the plan stops before the gains would end it.
      </Sources>
    </Page>
  );
}
