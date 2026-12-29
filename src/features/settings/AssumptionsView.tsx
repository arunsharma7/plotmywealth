import { REAL_MARKETS } from "../../edition";
import { BOND_RETURN, FIXED_RULES, realReturnOver, RULES_2027, TRUST_FUND } from "../../engine";
import type { PlanData, PlanSettings } from "../../types";
import { formatPercent } from "../../ui/charts";
import { Mark, NumberInput, Page, Section, SettingRow, Switch } from "../../ui/components";
import { SourceList } from "../explain/SourceList";
import { DATA_CREDIT, DATA_NOTE, FIRST_YEAR, HISTORY } from "../markets";
import { realReturn } from "../plan/labels";

export interface AssumptionsViewProps {
  plan: PlanData;
  onChange: (next: PlanSettings) => void;
}

export function AssumptionsView({ plan, onChange }: AssumptionsViewProps) {
  const { settings } = plan;
  const patch = (updates: Partial<PlanSettings>) => onChange({ ...settings, ...updates });
  const percent = (value: number, onValue: (value: number) => void, min: number, max: number) => (
    <NumberInput scale={100} suffix="%" min={min} max={max} value={value} onChange={(next) => next !== undefined && onValue(next)} />
  );
  const choice = <T extends string>(label: string, value: T, onValue: (value: T) => void, options: readonly (readonly [T, string])[]) => (
    <select className="pmw-input" aria-label={label} value={value} onChange={(event) => onValue(event.target.value as T)}>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  );
  const past = realReturnOver(FIRST_YEAR, HISTORY.length, 1);
  const ownBenefit = plan.income.some((item) => item.incomeType === "socialSecurity");
  const hasHouse = plan.realAssets.some((item) => item.assetType === "house");

  return (
    <Page
      title={<>Your money grows <Mark>{formatPercent(realReturn(settings, BOND_RETURN))} a year</Mark> after inflation</>}
      lead="These choices shape every answer. Each one says what it does, and you can change any of them. They are guesses about years that haven't happened."
    >
      <div className="pmw-setting-columns">
        <Section title="How money is used">
          <div>
            <SettingRow title="Savings are used" note="Cash goes first and a Roth last. Withdrawals has more choices">
              {choice(
                "Savings are used",
                settings.withdrawalStrategy === "proportional" ? "proportional" : settings.drawOrder ?? "brokerageFirst",
                (next) => patch(next === "proportional" ? { withdrawalStrategy: next } : { withdrawalStrategy: "fixedPercent", drawOrder: next === "deferredFirst" ? next : undefined }),
                [["brokerageFirst", "Brokerage first"], ["deferredFirst", "401(k) first"], ["proportional", "From all at once"]],
              )}
            </SettingRow>
            <SettingRow title="Money left over in a year" note="Cash earns nothing here, so a large pile holds the plan back">
              {choice("Money left over in a year", settings.surplus ?? "cash", (surplus) => patch({ surplus }), [["brokerage", "Is invested"], ["cash", "Stays in cash"]])}
            </SettingRow>
            <SettingRow title="The plan fails at" note="With the second choice, nice-to-haves are dropped first and don't count as failing">
              {choice("The plan fails at", settings.failWhen ?? "anyBill", (failWhen) => patch({ failWhen }), [["anyBill", "A missed bill"], ["mustHaves", "A missed must-have"]])}
            </SettingRow>
            <Switch
              label="Sell the house before failing"
              description={hasHouse
                ? "Off is the cautious choice. When it's on, add the rent you would pay after that yourself."
                : "Add a house under Home and debts first."}
              checked={settings.sellHouseIfNeeded ?? false}
              disabled={!hasHouse}
              onChange={(sellHouseIfNeeded) => patch({ sellHouseIfNeeded })}
            />
          </div>
        </Section>

        <Section title="Markets and prices">
          <div>
            <SettingRow title="Stocks return" note={REAL_MARKETS ? "Growth a year, compounded, before inflation" : "A year on average, before inflation"}>{percent(settings.expectedReturn ?? 0.07, (expectedReturn) => patch({ expectedReturn }), -10, 20)}</SettingRow>
            <SettingRow title="Share in stocks" note={`The other ${Math.round(settings.bondAllocation * 100)}% is in bonds, at ${formatPercent(BOND_RETURN, 0)} a year`}>
              {percent(settings.stockAllocation, (stocks) => patch({ stockAllocation: stocks, bondAllocation: Math.round((1 - stocks) * 1e6) / 1e6 }), 0, 100)}
            </SettingRow>
            <SettingRow title="Yearly fees" note="Of funds and advisers, taken from the return">{percent(settings.feeRate ?? 0, (feeRate) => patch({ feeRate }), 0, 5)}</SettingRow>
            <SettingRow title="Inflation" note="Matters most for loans and pensions that don't rise">{percent(settings.inflationRate, (inflationRate) => patch({ inflationRate }), 0, 15)}</SettingRow>
            <Switch
              label="Retire into bad markets"
              description="Your first ten years without work repeat 1965 to 1974, when stocks and bonds both lost to inflation."
              checked={settings.badStart ?? false}
              onChange={(badStart) => patch({ badStart })}
            />
          </div>
          {REAL_MARKETS && past !== null && (
            <p className="pmw-small">
              Ups and downs come from real markets since {FIRST_YEAR}, moved to the averages above. We don't use history's own
              averages: US stocks grew {formatPercent(past)} a year after inflation in that time, and your plan
              assumes {formatPercent((1 + (settings.expectedReturn ?? 0.07)) / (1 + settings.inflationRate) - 1)}. {DATA_NOTE} {DATA_CREDIT}
            </p>
          )}
        </Section>

        <Section title="Tax and benefits">
          <div>
            <SettingRow title="State income tax" note="One flat rate. 0% if your state has none">{percent(settings.stateTaxRate ?? 0, (stateTaxRate) => patch({ stateTaxRate }), 0, 20)}</SettingRow>
            {!ownBenefit && (
              <>
                <SettingRow title="Social Security a year" note="In today's dollars, at the age below">
                  <NumberInput prefix="$" min={0} value={settings.socialSecurityAmount ?? 0} onChange={(socialSecurityAmount) => patch({ socialSecurityAmount: socialSecurityAmount ?? 0 })} />
                </SettingRow>
                <SettingRow title="Social Security from age" note="62 to 70">
                  <NumberInput min={62} max={70} value={settings.socialSecurityStartAge ?? 67} onChange={(age) => age !== undefined && patch({ socialSecurityStartAge: Math.round(age) })} />
                </SettingRow>
              </>
            )}
            <Switch
              label="Expect lower Social Security"
              description="Its reserves may run out in 2034. Without a new law, 83% of each benefit is paid after that, falling to 65% by 2100."
              checked={settings.lowerSocialSecurity ?? false}
              onChange={(lowerSocialSecurity) => patch({ lowerSocialSecurity })}
            />
            <SettingRow title="Spending goal" note="A year. Only used for Milestones">
              <NumberInput prefix="$" min={0} value={settings.retirementSpending ?? 60_000} onChange={(retirementSpending) => patch({ retirementSpending: retirementSpending ?? 0 })} />
            </SettingRow>
          </div>
        </Section>

        <Section title="Tax rules" meta={`${RULES_2027.year}, the newest that are out`}>
          <p className="pmw-small">
            Later years use the same brackets, raised with your inflation figure. Your plan never sends anything to these sites.
          </p>
          <SourceList sources={[...RULES_2027.sources, ...FIXED_RULES.sources, TRUST_FUND.source]} />
        </Section>
      </div>
    </Page>
  );
}
