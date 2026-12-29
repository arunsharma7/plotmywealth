import { agePrice, creditLimit, healthCoverStartAge, rulesFor, RULES_2027 } from "../../engine";
import type { HealthCover, PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatFullCurrency, roundCurrency } from "../../ui/charts";
import { type Column, DataTable, Mark, NumberInput, Page, Section, SettingRow, Sources, Switch } from "../../ui/components";
import { SourceList } from "../explain/SourceList";
import type { PageId } from "../pages";
import { CoverCurve } from "./CoverCurve";
import { costAt, coverYears, realFactor, type CoverYear } from "./taxes";
import { TaxTabs } from "./TaxTabs";

export interface HealthViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  onChange: (next: PlanSettings) => void;
  onGo: (page: PageId) => void;
}

const listAges = (years: readonly CoverYear[]): string => {
  const ages = years.map((year) => year.age);
  if (ages.length <= 2) return ages.join(" and ");
  return ages.at(-1)! - ages[0] === ages.length - 1 ? `${ages[0]} to ${ages.at(-1)}` : `${ages.slice(0, -1).join(", ")} and ${ages.at(-1)}`;
};

export function HealthView({ plan, snapshots, onChange, onGo }: HealthViewProps) {
  const { settings } = plan;
  const cover = settings.health ?? {};
  const patch = (updates: HealthCover) => onChange({ ...settings, health: { ...cover, ...updates } });
  const people = settings.filingStatus === "marriedFilingJointly" ? 2 : 1;
  const household = cover.household ?? people;
  const premium = cover.premium ?? 0;
  const retirementAge = Math.max(healthCoverStartAge(settings), settings.currentAge);
  const partnerThen = settings.partnerAge === undefined ? retirementAge : settings.partnerAge + retirementAge - settings.currentAge;
  const needsCover = retirementAge < 65 || (people === 2 && partnerThen < 65);
  const untilBothRetire = people === 2 && settings.partnerAge !== undefined && settings.partnerRetirementAge !== undefined;

  const all = coverYears(plan, snapshots);
  const years = all.filter((year) => year.state !== "abroad");
  const away = all.filter((year) => year.state === "abroad");
  // One curve for each size of household, because its limits differ.
  const households = [...new Set(years.map((year) => year.household))].map((size) => years.filter((year) => year.household === size));
  const over = years.filter((year) => year.state === "over");
  const under = years.filter((year) => year.state === "under");
  const paid = years.reduce((sum, year) => sum + year.pays, 0);
  const saved = years.reduce((sum, year) => sum + year.credit, 0);
  const rules = rulesFor(settings.currentYear);
  const real = realFactor(settings, years[0]?.year ?? settings.currentYear + 1);
  // Of the years that are over the limit when there are any, or else of the first years.
  const limit = (over[0] ?? years[0])?.limit ?? creditLimit(household, rules, real);
  const buyerAge = Math.min(settings.currentAge, 64);
  const dearer = agePrice(retirementAge, buyerAge, rules);

  const title = !needsCover
    ? "You go from work straight to Medicare"
    : premium <= 0 && all.length === 0
      ? <>Health coverage before 65 <Mark>isn't in your plan</Mark> yet</>
      : years.length === 0 && away.length > 0
        ? <>You buy health coverage <Mark>abroad</Mark>, not in the US</>
        : over.length > 0
          ? <>At {listAges(over)} your income is over the limit, and <Mark>the credit is gone</Mark></>
          : <>Health coverage costs about <Mark>{roundCurrency(paid / Math.max(1, years.length))} a year</Mark> until Medicare</>;

  const lead = !needsCover
    ? "Medicare starts at 65, so there are no years in between to pay for."
    : premium <= 0 && all.length === 0
      ? "Between work and Medicare at 65 you buy your own. A credit pays part of it while your income stays under a limit."
      : years.length === 0 && away.length > 0
        ? "The US credit is only for people who live in the US. You set what coverage costs there under Life abroad."
        : over.length > 0
          ? `Below ${roundCurrency(limit)} a year, a credit pays part of the price. One dollar more, and you pay all of it.`
          : `The credit pays about ${roundCurrency(saved / Math.max(1, years.length))} a year. It ends one dollar above ${roundCurrency(limit)} of income.`;

  const smaller = households.length > 1 && over.length === 0 ? households[1][0] : null;

  const columns: Column<CoverYear>[] = [
    { id: "age", label: "Age", value: (row) => row.age },
    { id: "income", label: "Income that counts", number: true, value: (row) => formatFullCurrency(row.income) },
    { id: "full", label: "Full price", number: true, wide: true, value: (row) => formatFullCurrency(row.full) },
    { id: "credit", label: "Credit", number: true, value: (row) => (row.credit > 0.5 ? formatFullCurrency(row.credit) : "None") },
    { id: "pays", label: "You pay", number: true, value: (row) => formatFullCurrency(row.pays) },
  ];

  return (
    <Page
      advice
      title={title}
      lead={smaller ? `${lead} From ${smaller.age}, when you live on alone, it ends above ${roundCurrency(smaller.limit)}.` : lead}
      tabs={<TaxTabs active="health" onGo={onGo} />}
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">How to stay under the limit</h2>
          <div className="pmw-note"><p>Only income counts, not spending. Money from a Roth or from cash adds nothing. From a brokerage account, only the gain counts.</p>
            <button type="button" className="pmw-link" onClick={() => onGo("withdrawals")}>Change what pays first</button></div>
          <div className="pmw-note"><h3>A very low income</h3><p>In states that expanded Medicaid, people a little above the poverty line get Medicaid and no credit. The plan counts a credit there, so check with your state.</p></div>
          <div className="pmw-note"><h3>Congress has changed this before</h3><p>The app uses the rules for 2027 in every year. Treat years far ahead as a guess.</p></div>
        </section>
      )}
    >
      {under.length > 0 && (
        <div className="pmw-alert" role="note">
          At {listAges(under)} your income is under the poverty line of {roundCurrency(under[0].line)}. There is usually no credit below it, and in many states Medicaid takes its place. The plan counts the full price.
        </div>
      )}

      {households.map((group) => (
        <Section
          key={group[0].household} title={`What you pay, by income${households.length > 1 ? `, with ${group[0].household} on the tax return` : ""}`}
          meta={households.length > 1 ? `The credit ends above ${roundCurrency(group[0].limit)}` : "Dots are your ages"}
        >
          <CoverCurve
            costAt={(income) => costAt(income, group[0].full, group[0].line, rules)}
            floor={group[0].line} limit={group[0].limit} years={group}
          />
        </Section>
      ))}
      {years.length > 0 && away.length > 0 && <p>From {away[0].age} you buy coverage abroad, with no US credit. Its price is under Life abroad.</p>}

      <Section title="Your coverage">
        <div>
          {needsCover && (
            <>
              <SettingRow title={`Full price a year at ${Math.min(64, retirementAge)}, each`} note={`Of the second-cheapest silver plan where you live, before any credit. HealthCare.gov shows it without an account: enter ${Math.min(64, retirementAge)} as your age${dearer > 1.05 ? `, because it costs about ${dearer.toFixed(1)} times what it does at ${buyerAge}` : ""}`}>
                <NumberInput prefix="$" min={0} max={200_000} value={premium} onChange={(value) => patch({ premium: value ?? 0 })} />
              </SettingRow>
              <SettingRow title="People on your tax return" note="Children you claim count too">
                <NumberInput min={1} max={12} value={household} onChange={(value) => patch({ household: Math.round(value ?? people) })} />
              </SettingRow>
            </>
          )}
          {untilBothRetire && (
            <Switch
              label="Job health cover until both stop"
              description="Marketplace health cover waits until both of you have stopped work"
              checked={cover.coverUntilBothRetire ?? false}
              onChange={(coverUntilBothRetire) => patch({ coverUntilBothRetire: coverUntilBothRetire || undefined })}
            />
          )}
          <Switch
            label="Add Medicare premiums from 65"
            description={`Part B is ${formatFullCurrency(RULES_2027.health.partB * 12)} a year each in 2027, and more with a high income two years before. Leave it off if your spending already has it.`}
            checked={cover.medicare ?? false}
            onChange={(medicare) => patch({ medicare })}
          />
        </div>
        <p className="pmw-small">The plan adds these to your spending. Take them out of your own spending lines, so that they don't count twice.</p>
      </Section>

      {all.length > 0 && (
        <Section title="Year by year" meta="Today's dollars">
          <DataTable caption="Cost of the health coverage that you buy, in each year" columns={columns} rows={all} rowKey={(row) => row.year} />
        </Section>
      )}

      <Sources>
        Before retirement the plan assumes that an employer pays. The price rises with age by the federal curve, and a few states use their own. Coverage that your partner's job offers, and income of children who file, can change the credit and aren't counted. A plan that starts at 64 or later uses the base Medicare premium for its first two years. After you stop work you can ask Social Security to go by a newer year, and the plan doesn't count that. The poverty line is the one for the 48 states and DC; Alaska and Hawaii have higher ones. Medicare drug plans aren't included, only the extra for a high income.
      </Sources>
      <SourceList sources={RULES_2027.sources.filter((source) => /Health|Poverty|Medicare/.test(source.topic))} />
    </Page>
  );
}
