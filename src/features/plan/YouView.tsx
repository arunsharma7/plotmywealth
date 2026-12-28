import type { PlanSettings } from "../../types";
import { Button, Field, Mark, NumberInput, Page, SettingRow, Switch } from "../../ui/components";
import type { PageId } from "../pages";

export function YouView({ settings, onChange, onGo }: { settings: PlanSettings; onChange: (next: PlanSettings) => void; onGo: (page: PageId) => void }) {
  const patch = (updates: Partial<PlanSettings>) => onChange({ ...settings, ...updates });
  const retirementAge = settings.retirementAge ?? 65;
  const working = retirementAge > settings.currentAge;
  const couple = settings.partnerAge !== undefined;
  const age = (value: number, onAge: (value: number) => void, min: number, max: number) => (
    <NumberInput value={value} min={min} max={max} onChange={(next) => next !== undefined && onAge(Math.round(next))} />
  );
  return (
    <Page
      title={working
        ? <>You stop work at <Mark>{retirementAge}</Mark>, in {settings.currentYear + retirementAge - settings.currentAge}</>
        : <>You stopped work at <Mark>{retirementAge}</Mark></>}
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
          onChange={(on) => patch(on ? { partnerAge: settings.currentAge, filingStatus: "marriedFilingJointly" } : { partnerAge: undefined })}
        />
        {settings.partnerAge !== undefined && (
          <SettingRow title="Your partner's age" note={`In ${settings.currentYear}`}>
            {age(settings.partnerAge, (partnerAge) => patch({ partnerAge }), 16, 110)}
          </SettingRow>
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
