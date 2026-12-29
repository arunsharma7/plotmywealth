import type { FormEvent } from "react";
import { v4 as uuidv4 } from "uuid";
import { BOND_RETURN } from "../../engine";
import { realReturn } from "../plan/labels";
import type { CustomMilestone, PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { LifeTimeline, formatFullCurrency, type TimelineTarget } from "../../ui/charts";
import { Button, Facts, Field, Lines, Mark, NumberInput, Page, Section } from "../../ui/components";
import type { PageId } from "../pages";
import type { EditableItemType } from "../types";

export interface MilestonesViewProps {
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  settings: PlanSettings;
  onSelectYear: (year: number) => void;
  plan?: PlanData;
  onChange?: (next: PlanSettings) => void;
  /** When given, deleting a milestone also unbinds the items that followed it, keeping their years. */
  onUpdatePlan?: (updater: (current: PlanData) => PlanData) => void;
  /** Opens a timeline pin's page, or the item behind it. */
  onGo?: (page: PageId) => void;
  onEditItem?: (type: EditableItemType, id: string) => void;
}

const THRESHOLDS = [25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000];

export function MilestonesView({ snapshots, settings, onSelectYear, plan, onChange, onUpdatePlan, onGo, onEditItem }: MilestonesViewProps) {
  const spending = settings.retirementSpending ?? 60_000;
  const retirementAge = settings.retirementAge ?? 65;
  // Growth after inflation, because the amounts are in today's dollars.
  const realGrowth = realReturn(settings, BOND_RETURN);

  const fiSnap = snapshots.find((s) => s.savings * 0.03 >= spending);
  const coastSnap = snapshots.find((s) => {
    const yearsToGo = Math.max(0, retirementAge - s.age);
    return s.savings * Math.pow(1 + realGrowth, yearsToGo) >= spending * 25;
  });

  const milestones = [...(settings.milestones ?? [])].sort((a, b) => a.age - b.age);
  const editable = onChange !== undefined;
  const linkedCount = (id: string): number => [
    ...(plan?.income ?? []),
    ...(plan?.expenses ?? []),
    ...(plan?.cashFlowPriorities ?? []),
  ].filter((item) => item.startMilestoneId === id || item.endMilestoneId === id).length;

  const selectMoment = (target: TimelineTarget) => {
    if (target.itemType && target.itemId && onEditItem) onEditItem(target.itemType, target.itemId);
    else onGo?.(target.page);
  };
  const save = (next: CustomMilestone[]) => onChange?.({ ...settings, milestones: next });
  const updateMilestone = (id: string, changes: Partial<CustomMilestone>) => {
    // A milestone with no name would read as blank everywhere it is named, so refuse an empty rename.
    if (changes.name !== undefined && changes.name.trim() === "") return;
    save((settings.milestones ?? []).map((milestone) => (milestone.id === id ? { ...milestone, ...changes } : milestone)));
  };
  const removeMilestone = (id: string) => {
    if (!onUpdatePlan) {
      save((settings.milestones ?? []).filter((milestone) => milestone.id !== id));
      return;
    }
    // One update: drop the milestone and turn each item that followed it into plain years,
    // so nothing is left pointing at a moment that no longer exists.
    onUpdatePlan((current) => {
      const milestone = current.settings.milestones?.find((item) => item.id === id);
      const year = milestone ? current.settings.currentYear + milestone.age - current.settings.currentAge : undefined;
      type Bound = { startYear: number; endYear?: number; startEvent?: string; endEvent?: string; startMilestoneId?: string; endMilestoneId?: string };
      const unbind = <T extends Bound>(item: T): T => {
        if (item.startMilestoneId !== id && item.endMilestoneId !== id) return item;
        const next = { ...item, startMilestoneId: item.startMilestoneId === id ? undefined : item.startMilestoneId, endMilestoneId: item.endMilestoneId === id ? undefined : item.endMilestoneId };
        if (item.startMilestoneId === id) {
          next.startEvent = undefined;
          if (year !== undefined) next.startYear = year;
        }
        if (item.endMilestoneId === id) {
          next.endEvent = undefined;
          if (year !== undefined) next.endYear = year - 1;
        }
        return next;
      };
      return {
        ...current,
        settings: { ...current.settings, milestones: (current.settings.milestones ?? []).filter((item) => item.id !== id) },
        income: current.income.map(unbind),
        expenses: current.expenses.map(unbind),
        cashFlowPriorities: current.cashFlowPriorities.map(unbind),
      };
    });
  };

  const addMilestone = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onChange) return;
    const form = event.currentTarget;
    const nameInput = form.elements.namedItem("milestone-name") as HTMLInputElement | null;
    const ageInput = form.elements.namedItem("milestone-age") as HTMLInputElement | null;
    const name = nameInput?.value.trim() ?? "";
    const rawAge = Number(ageInput?.value);
    if (!name || ageInput?.value.trim() === "" || !Number.isFinite(rawAge)) return;
    const age = Math.min(settings.maxAge, Math.max(settings.currentAge, Math.round(rawAge)));
    // The same moment twice is a double submission, not two milestones.
    if ((settings.milestones ?? []).some((milestone) => milestone.age === age && milestone.name.trim().toLowerCase() === name.toLowerCase())) return;
    save([...(settings.milestones ?? []), { id: uuidv4(), name, age }]);
    form.reset();
  };

  return (
    <Page
      title={fiSnap
        ? <>Work becomes a choice at <Mark>{fiSnap.age}</Mark></>
        : <>Savings don't replace <Mark>all your spending</Mark> yet</>}
      lead={`That is when 3% of your savings covers ${formatFullCurrency(spending)} a year. Set that amount under Assumptions.`}
    >
      <Facts items={[
        {
          label: "Savings carry themselves",
          value: coastSnap ? `Age ${coastSnap.age}` : "Not reached",
          note: `they would grow to 25 years of spending by ${retirementAge} with no more saving`,
        },
        { label: "Retirement", value: `Age ${retirementAge}`, note: `in ${settings.currentYear + (retirementAge - settings.currentAge)}` },
        { label: "Plan runs until", value: `Age ${settings.maxAge}`, note: `${snapshots.length} years` },
      ]} />

      {plan && <LifeTimeline plan={plan} onSelect={selectMoment} />}

      {(editable || milestones.length > 0) && (
        <Section title="Life milestones" meta="Move a moment and everything tied to it follows">
          {milestones.length === 0 ? (
            <p className="pmw-small">No milestones yet. Add a moment, then tie income, spending or saving to it.</p>
          ) : (
            <div className="pmw-lines">
              {milestones.map((milestone) => {
                const year = settings.currentYear + milestone.age - settings.currentAge;
                const linked = linkedCount(milestone.id);
                const linkedText = linked === 0
                  ? "Nothing follows it yet"
                  : `${linked} ${linked === 1 ? "item follows" : "items follow"} it`;
                return (
                  <div key={milestone.id} className="pmw-setting-row" role="group" aria-label={milestone.name}>
                    <div className="pmw-field-grid" style={{ flex: "1 1 20rem" }}>
                      <Field label="Name">
                        <input
                          className="pmw-input"
                          type="text"
                          aria-label={`${milestone.name || "Milestone"} name`}
                          value={milestone.name}
                          disabled={!editable}
                          onChange={(event) => updateMilestone(milestone.id, { name: event.target.value })}
                        />
                      </Field>
                      <Field label="Age" hint={`In ${year}`}>
                        <NumberInput
                          label={`${milestone.name || "Milestone"} age`}
                          min={settings.currentAge}
                          max={settings.maxAge}
                          value={milestone.age}
                          onChange={(next) => next !== undefined && updateMilestone(milestone.id, {
                            age: Math.min(settings.maxAge, Math.max(settings.currentAge, Math.round(next))),
                          })}
                        />
                      </Field>
                    </div>
                    <span className="pmw-small">{linkedText}</span>
                    {editable && (
                      <Button size="sm" variant="danger" aria-label={`Remove ${milestone.name || "milestone"}`} onClick={() => removeMilestone(milestone.id)}>Remove</Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {editable && (
            <form className="pmw-field-grid" aria-label="Add a milestone" onSubmit={addMilestone}>
              <Field label="Milestone name">
                <input className="pmw-input" type="text" name="milestone-name" placeholder="Sabbatical" required />
              </Field>
              <Field label="At age" hint={`Between ${settings.currentAge} and ${settings.maxAge}`}>
                <input className="pmw-input" type="text" inputMode="numeric" name="milestone-age" placeholder={String(settings.currentAge)} required />
              </Field>
              <div className="pmw-actions">
                <Button type="submit" variant="secondary">Add a milestone</Button>
              </div>
            </form>
          )}
        </Section>
      )}

      <Section title="What you own passes" meta="Today's dollars, after debt">
        <Lines items={THRESHOLDS.flatMap((threshold) => {
          const hit = snapshots.find((year) => year.netWorth >= threshold);
          return hit ? [{ id: String(threshold), title: formatFullCurrency(threshold), meta: `In ${hit.year}`, value: `Age ${hit.age}`, onClick: () => onSelectYear(hit.year) }] : [];
        })} empty="Nothing yet. The first mark is $25,000." />
      </Section>
    </Page>
  );
}
