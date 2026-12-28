import type { ReactNode } from "react";
import { claimingAge, hasSocialSecurity, yearlySpendingTotal } from "../../engine";
import type { PlanChanges, PlanData } from "../../types";
import { roundCurrency } from "../../ui/charts";
import { NumberInput, RangeInput, SettingRow, Switch } from "../../ui/components";

/** Leaves out what matches the plan again, so that a mix only holds real changes. */
function clean(changes: PlanChanges, plan: PlanData): PlanChanges {
  const { settings } = plan;
  const next = { ...changes };
  if (next.retirementAge === (settings.retirementAge ?? 65)) delete next.retirementAge;
  if (!next.spending) delete next.spending;
  if (next.claimingAge === claimingAge(plan)) delete next.claimingAge;
  if (!next.badStart && !settings.badStart) delete next.badStart;
  if (!next.lowerSocialSecurity && !settings.lowerSocialSecurity) delete next.lowerSocialSecurity;
  for (const key of ["trimExtras", "oneCost", "partTime"] as const) if (next[key] === undefined) delete next[key];
  return next;
}

/** The levers. Each one shows where the plan stands until it is moved. */
export function MixControls({ plan, changes, onChange }: { plan: PlanData; changes: PlanChanges; onChange: (next: PlanChanges) => void }): ReactNode {
  const { settings } = plan;
  const patch = (updates: PlanChanges) => onChange(clean({ ...changes, ...updates }, plan));
  const planAge = settings.retirementAge ?? 65;
  const retirementAge = changes.retirementAge ?? planAge;
  const working = planAge > settings.currentAge;

  const yearly = yearlySpendingTotal(plan);
  const step = yearly >= 150_000 ? 5000 : yearly >= 50_000 ? 2000 : 1000;
  const reach = Math.max(step, Math.floor((yearly * 0.4) / step) * step);
  const spending = changes.spending ?? 0;

  const extras = plan.expenses.filter((item) => !item.isEssential);
  const planTrims = extras.length > 0 && extras.every((item) => item.canShrink);
  const claim = changes.claimingAge ?? claimingAge(plan);
  const canClaimLater = hasSocialSecurity(plan) && settings.currentAge < claimingAge(plan) && settings.currentAge < 70;
  const { oneCost, partTime } = changes;
  const lastAge = settings.maxAge;

  return (
    <>
      {working && (
        <RangeInput
          label="Retire at" text={String(retirementAge)} value={retirementAge}
          min={settings.currentAge + 1} max={Math.min(lastAge - 1, Math.max(75, planAge))}
          onChange={(value) => patch({ retirementAge: value })}
        />
      )}
      {yearly > 0 && (
        <RangeInput
          label="Yearly spending"
          text={spending === 0 ? "As in your plan" : `${roundCurrency(Math.abs(spending))} ${spending > 0 ? "more" : "less"}`}
          value={spending} min={-reach} max={reach} step={step}
          onChange={(value) => patch({ spending: value })}
        />
      )}
      {canClaimLater && (
        <RangeInput
          label="Social Security from" text={String(claim)} value={claim}
          min={Math.max(62, settings.currentAge + 1)} max={70}
          onChange={(value) => patch({ claimingAge: value })}
        />
      )}
      <div>
        {extras.length > 0 && (
          <Switch
            label="Trim extras after bad markets"
            description="A fifth less on nice-to-haves while savings are far behind"
            checked={changes.trimExtras ?? planTrims}
            onChange={(on) => patch({ trimExtras: on === planTrims ? undefined : on })}
          />
        )}
        {working && (
          <Switch
            label="Work part-time after that"
            description="Earn some of what you spend for a few years"
            checked={partTime !== undefined}
            onChange={(on) => patch({ partTime: on ? { amount: 20_000, years: 3 } : undefined })}
          />
        )}
        {partTime && (
          <>
            <SettingRow title="Pay a year" note="Before tax, in today's dollars">
              <NumberInput prefix="$" min={0} max={1_000_000} value={partTime.amount} onChange={(amount) => patch({ partTime: { ...partTime, amount: amount ?? 0 } })} />
            </SettingRow>
            <SettingRow title="For how many years">
              <NumberInput min={1} max={30} value={partTime.years} onChange={(years) => patch({ partTime: { ...partTime, years: Math.round(years ?? 1) } })} />
            </SettingRow>
          </>
        )}
        <Switch
          label="Pay for one big thing"
          description="A roof, a wedding or a year of care"
          checked={oneCost !== undefined}
          onChange={(on) => patch({ oneCost: on ? { amount: 30_000, age: Math.min(lastAge, Math.max(settings.currentAge, retirementAge) + 5) } : undefined })}
        />
        {oneCost && (
          <>
            <SettingRow title="It costs" note="In today's dollars">
              <NumberInput prefix="$" min={0} max={100_000_000} value={oneCost.amount} onChange={(amount) => patch({ oneCost: { ...oneCost, amount: amount ?? 0 } })} />
            </SettingRow>
            <SettingRow title="When you're">
              <NumberInput min={settings.currentAge} max={lastAge} value={oneCost.age} onChange={(age) => patch({ oneCost: { ...oneCost, age: Math.round(age ?? retirementAge) } })} />
            </SettingRow>
          </>
        )}
        <Switch
          label="Retire into bad markets"
          description="The first ten years go like 1965 to 1974"
          checked={changes.badStart ?? settings.badStart ?? false}
          onChange={(badStart) => patch({ badStart })}
        />
        {hasSocialSecurity(plan) && (
          <Switch
            label="Lower Social Security"
            description="83% from 2035, falling to 65% by 2100, if no law changes"
            checked={changes.lowerSocialSecurity ?? settings.lowerSocialSecurity ?? false}
            onChange={(lowerSocialSecurity) => patch({ lowerSocialSecurity })}
          />
        )}
      </div>
    </>
  );
}
