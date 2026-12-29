import type { PlanSettings } from "../../types";
import { Button, Field, Mark, NumberInput, Page, SettingRow, Switch } from "../../ui/components";
import type { PageId } from "../pages";

export function YouView({ settings, onChange, onGo }: { settings: PlanSettings; onChange: (next: PlanSettings) => void; onGo: (page: PageId) => void }) {
  const patch = (updates: Partial<PlanSettings>) => onChange({ ...settings, ...updates });
  const retirementAge = settings.retirementAge ?? 65;
  const working = retirementAge > settings.currentAge;
  const couple = settings.partnerAge !== undefined;
  const yourRetirementYear = settings.currentYear + retirementAge - settings.currentAge;
  const partnerRetirementAge = couple
    ? settings.partnerRetirementAge ?? settings.partnerAge! + (retirementAge - settings.currentAge)
    : retirementAge;
  const partnerRetiresAtYourAge = couple ? settings.currentAge + partnerRetirementAge - settings.partnerAge! : retirementAge;
  const partnerRetirementYear = settings.currentYear + partnerRetiresAtYourAge - settings.currentAge;
  const partnerDistinct = couple && settings.partnerRetirementAge !== undefined && partnerRetiresAtYourAge !== retirementAge;
  const partnerVerb = partnerRetirementYear <= settings.currentYear ? "stopped" : "stops";
  const age = (value: number, onAge: (value: number) => void, min: number, max: number) => (
    <NumberInput value={value} min={min} max={max} onChange={(next) => next !== undefined && onAge(Math.round(next))} />
  );
  return (
    <Page
      title={working
        ? <>You stop work at <Mark>{retirementAge}</Mark>, in {yourRetirementYear}{partnerDistinct ? `, and your partner ${partnerVerb} in ${partnerRetirementYear}` : ""}</>
        : <>You stopped work at <Mark>{retirementAge}</Mark>{partnerDistinct ? `, and your partner ${partnerVerb} in ${partnerRetirementYear}` : ""}</>}
      lead={`The plan starts in ${settings.currentYear} and runs until you're ${settings.maxAge}. Everything that ends or starts when you retire moves with that age.`}
    >
      <div className="pmw-settings-grid">
        <Field label="Your age" hint={`In ${settings.currentYear}`}>
          {age(settings.currentAge, (currentAge) => patch({ currentAge, maxAge: Math.max(settings.maxAge, currentAge + 1) }), 16, 110)}
        </Field>
        <Field label="Age you stop work" hint="Pay that ends when you retire ends the year before">{age(retirementAge, (next) => patch({ retirementAge: next }), 18, 110)}</Field>
        <Field label="Plan until age" hint="Longer is the safer choice">{age(settings.maxAge, (maxAge) => patch({ maxAge }), settings.currentAge + 1, 120)}</Field>
        <Field label="First year of the plan" hint="Move it on once a year, with your age and balances">
          {age(settings.currentYear, (currentYear) => patch({ currentYear }), 2000, 2100)}
        </Field>
      </div>
      <div>
        <Switch
          label="Plan with a partner"
          description="Their age decides when their accounts open, when they must withdraw and when the bigger deduction starts."
          checked={couple}
          onChange={(on) => patch(on
            ? { partnerAge: settings.currentAge, filingStatus: "marriedFilingJointly" }
            : {
                partnerAge: undefined,
                partnerRetirementAge: undefined,
                ...(settings.health ? { health: { ...settings.health, coverUntilBothRetire: undefined } } : {}),
              })}
        />
        {settings.partnerAge !== undefined && (
          <>
            <SettingRow title="Your partner's age" note={`In ${settings.currentYear}`}>
              {age(settings.partnerAge, (partnerAge) => patch({ partnerAge }), 16, 110)}
            </SettingRow>
            <SettingRow title="Age your partner stops work" note={`In ${partnerRetirementYear} (when you're ${partnerRetiresAtYourAge})`}>
              {age(partnerRetirementAge, (partnerRetirementAge) => patch({ partnerRetirementAge }), 16, 110)}
            </SettingRow>
            {settings.filingStatus === "marriedFilingJointly" && (
              <Switch
                label="Job health cover until both stop"
                description="Marketplace health cover waits until both of you have stopped work"
                checked={settings.health?.coverUntilBothRetire ?? false}
                onChange={(on) => patch({ health: { ...settings.health, coverUntilBothRetire: on || undefined } })}
              />
            )}
          </>
        )}
        <SettingRow title="How you file taxes" note="Joint brackets are about twice as wide">
          <select className="pmw-input" aria-label="How you file taxes" value={settings.filingStatus} onChange={(event) => patch({ filingStatus: event.target.value as PlanSettings["filingStatus"] })}>
            <option value="single">Single</option>
            <option value="marriedFilingJointly">Married, jointly</option>
          </select>
        </SettingRow>
      </div>
      <div className="pmw-actions"><Button onClick={() => onGo("milestones")}>See your milestones</Button></div>
    </Page>
  );
}
