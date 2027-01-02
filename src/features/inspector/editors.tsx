import { memo, useEffect, useRef, useState } from "react";
import { HAS_ACCOUNTS } from "../../edition";
import { claimingFactor, datedYears, eventYear, loanPayoffSummary } from "../../engine";
import { COMMON_CURRENCIES, lookupUsdRate, toUsdEquivalent, type FxRateResult } from "../../lib/fxRates";
import type {
  AccountType, CashFlowPriority, DefinedContributionAccount, Expense, IncomeSource, Liability, PlanData, PlanEvent, PlanSettings, RealAsset,
} from "../../types";
import { formatFullCurrency } from "../../ui/charts";
import { Button, Field, NumberInput, Segmented, Switch } from "../../ui/components";
import { ACCOUNT_LABELS, INCOME_LABELS } from "../plan/labels";

interface EditorProps<T> {
  item: T;
  plan: PlanData;
  patch: (changes: Partial<T>) => void;
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Field label={label}><input className="pmw-input" type="text" required value={value} onChange={(event) => onChange(event.target.value)} /></Field>;
}

function Choice<T extends string>({ label, hint, value, options, onChange }: {
  label: string; hint?: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <select className="pmw-input" value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </Field>
  );
}

function Money({ label, hint, value, onChange }: { label: string; hint?: string; value: number; onChange: (value: number) => void }) {
  return <Field label={label} hint={hint}><NumberInput prefix="$" min={0} value={value} onChange={(next) => onChange(next ?? 0)} /></Field>;
}

function OptionalNumber({ label, hint, value, placeholder, onChange, prefix, suffix, min, max }: {
  label: string; hint?: string; value: number | undefined; placeholder: string; onChange: (value: number | undefined) => void;
  prefix?: string; suffix?: string; min?: number; max?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      <NumberInput optional prefix={prefix} suffix={suffix} min={min} max={max} value={value} placeholder={placeholder} onChange={onChange} />
    </Field>
  );
}

function Percent({ label, hint, value, onChange, min = 0, max = 100 }: { label: string; hint?: string; value: number; onChange: (value: number) => void; min?: number; max?: number }) {
  return <Field label={label} hint={hint}><NumberInput scale={100} suffix="%" min={min} max={max} value={value} onChange={(next) => next !== undefined && onChange(next)} /></Field>;
}

const ownerOptions = (joint: boolean): readonly (readonly ["me" | "partner" | "joint", string])[] =>
  [["me", "You"], ["partner", "Your partner"], ...(joint ? [["joint", "Both of you"] as const] : [])];

const isCouple = ({ settings }: PlanData): boolean => settings.partnerAge !== undefined || settings.filingStatus === "marriedFilingJointly";

const isOnce = (
  item: Pick<IncomeSource | Expense, "startYear" | "endYear" | "startEvent" | "endEvent" | "startMilestoneId" | "endMilestoneId">,
  settings: PlanSettings,
): boolean => {
  if (item.startEvent || item.endEvent) return false;
  // Bound to a milestone that still exists, the resolved years decide — its raw years may coincide by chance.
  // A deleted milestone no longer binds, so its plain years count again.
  const bound = (id: string | undefined): boolean => id !== undefined && (settings.milestones ?? []).some((milestone) => milestone.id === id);
  if (bound(item.startMilestoneId) || bound(item.endMilestoneId)) return false;
  const { startYear, endYear } = datedYears(item, settings);
  return endYear !== undefined && endYear === startYear;
};

type DatedItem = Pick<IncomeSource | Expense | CashFlowPriority,
  "startYear" | "endYear" | "startEvent" | "endEvent" | "startMilestoneId" | "endMilestoneId"
>;
type MilestoneChoice = `milestone:${string}`;
type StartChoice = "now" | "year" | PlanEvent | MilestoneChoice;
type EndChoice = "never" | "year" | PlanEvent | MilestoneChoice;

const MILESTONE_PREFIX = "milestone:";
const isMilestoneChoice = (choice: string): choice is MilestoneChoice => choice.startsWith(MILESTONE_PREFIX);
const milestoneChoiceId = (choice: MilestoneChoice) => choice.slice(MILESTONE_PREFIX.length);
const isEventChoice = (choice: string): choice is PlanEvent =>
  choice === "retirement" || choice === "partnerRetirement" || choice === "medicare";

const milestoneChoices = (plan: PlanData): readonly (readonly [MilestoneChoice, string])[] =>
  [...(plan.settings.milestones ?? [])]
    .sort((a, b) => a.age - b.age)
    .map((milestone) => [`${MILESTONE_PREFIX}${milestone.id}`, `${milestone.name} (age ${milestone.age})`] as const);

const startChoices = (plan: PlanData): readonly (readonly [StartChoice, string])[] => [
  ["now", "Now"],
  ["retirement", "When you retire"],
  ...(isCouple(plan) ? [["partnerRetirement", "When your partner retires"] as const] : []),
  ["medicare", "At 65, with Medicare"],
  ...milestoneChoices(plan),
  ["year", "At an age"],
];

const endChoices = (plan: PlanData): readonly (readonly [EndChoice, string])[] => [
  ["never", "Never"],
  ["retirement", "When you retire"],
  ...(isCouple(plan) ? [["partnerRetirement", "When your partner retires"] as const] : []),
  ["medicare", "At 65, with Medicare"],
  ...milestoneChoices(plan),
  ["year", "Through an age"],
];

const milestoneExists = (id: string | undefined, settings: PlanSettings): boolean =>
  id !== undefined && (settings.milestones ?? []).some((milestone) => milestone.id === id);

const startChoiceOf = (item: DatedItem, settings: PlanSettings): StartChoice => {
  // A deleted milestone is not among the options, so fall back the way datedYears does.
  if (milestoneExists(item.startMilestoneId, settings)) return `${MILESTONE_PREFIX}${item.startMilestoneId}`;
  if (item.startEvent) return item.startEvent;
  return datedYears(item, settings).startYear <= settings.currentYear ? "now" : "year";
};

const endChoiceOf = (item: DatedItem, settings: PlanSettings): EndChoice => {
  if (milestoneExists(item.endMilestoneId, settings)) return `${MILESTONE_PREFIX}${item.endMilestoneId}`;
  if (item.endEvent) return item.endEvent;
  return item.endYear === undefined ? "never" : "year";
};

/** What a start choice changes. Clamps an end date that would fall before the new start. */
function startChanges(item: DatedItem, settings: PlanSettings, next: StartChoice): Partial<DatedItem> {
  const { startYear: resolvedStartYear, endYear: resolvedEndYear } = datedYears(item, settings);
  const clearMilestone = item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined };
  const clampEnd = (nextStartYear: number): Partial<DatedItem> =>
    resolvedEndYear !== undefined && nextStartYear > resolvedEndYear
      ? {
          endEvent: undefined,
          ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
          endYear: nextStartYear,
        }
      : {};
  if (isMilestoneChoice(next)) {
    const id = milestoneChoiceId(next);
    const milestone = settings.milestones?.find((entry) => entry.id === id);
    const nextStartYear = milestone === undefined ? item.startYear : settings.currentYear + milestone.age - settings.currentAge;
    return { startMilestoneId: id, startEvent: undefined, ...clampEnd(nextStartYear) };
  }
  if (isEventChoice(next)) {
    return { ...clearMilestone, startEvent: next, ...clampEnd(eventYear(next, settings)) };
  }
  const nextStartYear = next === "now" ? settings.currentYear : Math.max(resolvedStartYear, settings.currentYear + 1);
  return { ...clearMilestone, startEvent: undefined, startYear: nextStartYear, ...clampEnd(nextStartYear) };
}

/** What an end choice changes. An end before the resolved start clamps to the start year, unbound. */
function endChanges(item: DatedItem, settings: PlanSettings, next: EndChoice): Partial<DatedItem> {
  const { startYear: resolvedStartYear, endYear: resolvedEndYear } = datedYears(item, settings);
  const clearMilestone = item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined };
  const clampToStart: Partial<DatedItem> = { endEvent: undefined, endMilestoneId: undefined, endYear: resolvedStartYear };
  if (isMilestoneChoice(next)) {
    const id = milestoneChoiceId(next);
    const milestone = settings.milestones?.find((entry) => entry.id === id);
    const nextEndYear = milestone === undefined ? undefined : settings.currentYear + milestone.age - settings.currentAge - 1;
    if (nextEndYear !== undefined && nextEndYear < resolvedStartYear) return clampToStart;
    return { endMilestoneId: id, endEvent: undefined };
  }
  if (isEventChoice(next)) {
    if (eventYear(next, settings) - 1 < resolvedStartYear) return clampToStart;
    return { ...clearMilestone, endEvent: next };
  }
  if (next === "never") return { ...clearMilestone, endEvent: undefined, endYear: undefined };
  return { ...clearMilestone, endEvent: undefined, endYear: Math.max(resolvedStartYear, resolvedEndYear ?? eventYear("retirement", settings)) };
}

/** Start and end. Each can be a year, or an event that it then follows. */
function Dates({ item, plan, patch }: EditorProps<IncomeSource | Expense>) {
  const { settings } = plan;
  const oneTime = isOnce(item, settings);
  const isPartner = "owner" in item && item.owner === "partner" && settings.partnerAge !== undefined;
  const baseAge = isPartner ? settings.partnerAge! : settings.currentAge;
  const ageOf = (year: number) => baseAge + year - settings.currentYear;
  const yearOf = (age: number) => settings.currentYear + Math.round(age) - baseAge;
  const resolvedStartYear = datedYears(item, settings).startYear;
  const resolvedEndYear = datedYears(item, settings).endYear;
  const start: StartChoice = startChoiceOf(item, settings);
  const end: EndChoice = endChoiceOf(item, settings);
  const setStart = (nextStartYear: number) => patch({
    ...(item.startEvent === undefined ? {} : { startEvent: undefined }),
    ...(item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined }),
    startYear: nextStartYear,
    ...(resolvedEndYear !== undefined && nextStartYear > resolvedEndYear
      ? {
          endEvent: undefined,
          ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
          endYear: nextStartYear,
        }
      : {}),
  });
  const setEnd = (nextEndYear: number) => patch({
    ...(item.endEvent === undefined ? {} : { endEvent: undefined }),
    ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
    endYear: Math.max(resolvedStartYear, nextEndYear),
  });
  return (
    <>
      <Field label="How often">
        <Segmented
          ariaLabel="How often"
          value={oneTime ? "once" : "recurring"}
          options={[{ value: "recurring", label: "Every year" }, { value: "once", label: "Just once" }]}
          onChange={(mode) => {
            // Clicking the tab that is already on must not move dates (e.g. an ended one-time item, or an event end).
            if (mode === "once" && oneTime) return;
            if (mode === "recurring" && !oneTime) return;
            if (mode === "once") {
              const year = Math.max(settings.currentYear, resolvedStartYear);
              patch({
                startEvent: undefined,
                endEvent: undefined,
                ...(item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined }),
                ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                startYear: year, endYear: year, changeMode: "none", changeRate: undefined,
              });
            } else {
              patch({
                endEvent: undefined,
                ...(item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined }),
                ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                endYear: undefined,
              });
            }
          }}
        />
      </Field>
      {oneTime ? (
        <Field label={isPartner ? "At partner's age" : "At age"} hint={`In ${item.startYear}`}>
          <NumberInput
            min={0} max={120} value={ageOf(item.startYear)}
            onChange={(next) => {
              if (next === undefined) return;
              const year = yearOf(next);
              patch({ startYear: year, endYear: year });
            }}
          />
        </Field>
      ) : (
        <>
          <div className="pmw-field-grid">
            <Choice<StartChoice>
              label="Starts" value={start}
              options={startChoices(plan)}
              onChange={(next) => patch(startChanges(item, settings, next))}
            />
            <Choice<EndChoice>
              label="Ends" value={end}
              options={endChoices(plan)}
              onChange={(next) => patch(endChanges(item, settings, next))}
            />
          </div>
          {(start === "year" || end === "year") && (
            <div className="pmw-field-grid">
              {start === "year"
                ? (
                  <Field label={isPartner ? "Partner's start age" : "Start age"} hint={`In ${item.startYear}`}>
                    <NumberInput min={0} max={120} value={ageOf(item.startYear)} onChange={(next) => next !== undefined && setStart(yearOf(next))} />
                  </Field>
                )
                : <span />}
              {end === "year" && (
                <Field label={isPartner ? "Partner's last age" : "Last age"} hint={item.endYear === undefined ? undefined : `In ${item.endYear}`}>
                  <NumberInput
                    min={ageOf(resolvedStartYear)} max={120} value={item.endYear === undefined ? undefined : ageOf(item.endYear)}
                    onChange={(next) => next !== undefined && setEnd(yearOf(next))}
                  />
                </Field>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

const DEFERRED: readonly AccountType[] = ["401k", "IRA", "RRSP"];

/** What follows from the kind of account. Its name, owner and balance stay. */
function accountKind(accountType: AccountType): Partial<DefinedContributionAccount> {
  const deferred = DEFERRED.includes(accountType);
  return {
    accountType,
    isRoth: accountType === "RothIRA" || accountType === "TFSA",
    rmdType: deferred ? "own" : "none",
    allowWithdrawals: deferred ? "afterQualifiedAge" : "always",
    earlyWithdrawalPenaltyEnabled: deferred,
  };
}

export function AccountEditor({ item, plan, patch }: EditorProps<DefinedContributionAccount>) {
  const kinds = (Object.keys(ACCOUNT_LABELS) as AccountType[]).filter((kind) => (kind !== "RRSP" && kind !== "TFSA") || kind === item.accountType);
  const brokerage = item.accountType === "AfterTax" && !item.isRoth;
  const roth = item.accountType === "RothIRA" || (item.isRoth && DEFERRED.includes(item.accountType));
  return (
    <>
      <TextField label="Name" value={item.accountName} onChange={(accountName) => patch({ accountName })} />
      <Choice label="Kind" value={item.accountType} options={kinds.map((kind) => [kind, ACCOUNT_LABELS[kind]] as const)} onChange={(kind) => patch(accountKind(kind))} />
      {isCouple(plan) && <Choice label="Whose it is" value={item.owner} options={ownerOptions(!DEFERRED.includes(item.accountType))} onChange={(owner) => patch({ owner })} />}
      <Money
        label="Balance today" value={item.startingBalance}
        onChange={(startingBalance) => patch({ startingBalance, costBasis: (brokerage || roth) && item.costBasis < item.startingBalance ? Math.min(item.costBasis, startingBalance) : startingBalance })}
      />
      {roth && (
        <Money label="What you paid in" hint="Without growth. You can take this out before 59½ with no tax or penalty" value={item.costBasis} onChange={(costBasis) => patch({ costBasis: Math.min(costBasis, item.startingBalance) })} />
      )}
      {brokerage && (
        <>
          <Money label="What you paid for it" hint="Only the growth above this is taxed when you sell" value={item.costBasis} onChange={(costBasis) => patch({ costBasis: Math.min(costBasis, item.startingBalance) })} />
          <Percent label="Dividends a year" hint="Taxed each year, even when they stay invested" value={item.dividendYield ?? 0} max={20} onChange={(dividendYield) => patch({ dividendYield })} />
        </>
      )}
      {(item.accountType === "401k" || item.accountType === "IRA") && (
        <Switch label="It's a Roth account" description="You paid tax on the way in, so nothing is taxed on the way out" checked={item.isRoth} onChange={(isRoth) => patch({ isRoth, rmdType: isRoth ? "none" : "own" })} />
      )}
    </>
  );
}

export function IncomeEditor({ item, plan, patch }: EditorProps<IncomeSource>) {
  const { settings } = plan;
  const isBenefit = item.incomeType === "socialSecurity";
  const oneTime = isOnce(item, settings);
  const firstAge = item.owner === "partner" ? settings.partnerAge ?? settings.currentAge : settings.currentAge;
  const claimAge = Math.min(70, Math.max(62, firstAge + item.startYear - settings.currentYear));
  return (
    <>
      <Choice
        label="Kind" value={item.incomeType} options={Object.entries(INCOME_LABELS) as [IncomeSource["incomeType"], string][]}
        onChange={(incomeType) => patch({
          incomeType,
          ...(incomeType === "socialSecurity"
            ? {
                startEvent: undefined, endEvent: undefined, endYear: undefined,
                ...(item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined }),
                ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                changeMode: "none", startYear: settings.currentYear + Math.max(0, 67 - firstAge),
              }
            : incomeType === "salary"
              ? {
                  endEvent: item.owner === "partner" ? "partnerRetirement" : "retirement",
                  ...(item.startEvent === "retirement" || item.startEvent === "partnerRetirement"
                    ? { startEvent: item.owner === "partner" ? "partnerRetirement" as const : "retirement" as const }
                    : {}),
                  ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                }
              : {}),
        })}
      />
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      {isCouple(plan) && (
        <Choice
          label="Whose it is" value={item.owner}
          options={ownerOptions(false) as readonly (readonly ["me" | "partner", string])[]}
          onChange={(owner) => patch({
            owner,
            ...(item.incomeType === "salary"
              ? {
                  ...(item.endEvent === "retirement" || item.endEvent === "partnerRetirement"
                    ? { endEvent: owner === "partner" ? "partnerRetirement" as const : "retirement" as const }
                    : {}),
                  ...(item.startEvent === "retirement" || item.startEvent === "partnerRetirement"
                    ? { startEvent: owner === "partner" ? "partnerRetirement" as const : "retirement" as const }
                    : {}),
                }
              : {}),
          })}
        />
      )}
      <Money label={oneTime ? "Amount" : "Amount a year"} hint={isBenefit ? `At ${claimAge}, in today's dollars. Your statement on ssa.gov has your own figure` : "Before tax, in today's dollars"} value={item.amount} onChange={(amount) => patch({ amount })} />
      {isBenefit ? (
        <Field label="From age" hint="62 to 70. Moving it changes the amount too">
          <NumberInput
            min={62} max={70} value={claimAge}
            onChange={(age) => {
              if (age === undefined) return;
              const next = Math.round(age);
              patch({ startYear: settings.currentYear + next - firstAge, amount: Math.round((item.amount * claimingFactor(next)) / claimingFactor(claimAge)) });
            }}
          />
        </Field>
      ) : (
        <>
          <Dates item={item} plan={plan} patch={patch} />
          {!oneTime && (
            <Percent
              label="Raise a year" hint="On top of inflation. 0% keeps up with prices" min={-10} max={20}
              value={item.changeMode === "fixedGrowth" ? item.changeRate ?? 0 : 0}
              onChange={(changeRate) => patch(changeRate === 0 ? { changeMode: "none", changeRate: undefined } : { changeMode: "fixedGrowth", changeRate })}
            />
          )}
          <Switch label="Rises with inflation" description="Turn it off for a pension or annuity that stays the same in dollars" checked={item.currencyMode === "todaysCurrency"} onChange={(on) => patch({ currencyMode: on ? "todaysCurrency" : "actualCurrency" })} />
        </>
      )}
      {item.incomeType === "salary" && (
        <>
          <div className="pmw-field-grid">
            <OptionalNumber label="Employer adds" hint="Of what you save" suffix="%" min={0} max={200} value={item.employerMatchPercent} placeholder="0" onChange={(employerMatchPercent) => patch({ employerMatchPercent })} />
            <OptionalNumber label="Up to" hint="Of this pay" suffix="%" min={0} max={100} value={item.employerMatchLimit} placeholder="Any" onChange={(employerMatchLimit) => patch({ employerMatchLimit })} />
          </div>
          <OptionalNumber label="And no more than, a year" prefix="$" min={0} value={item.employerMatchCap} placeholder="No limit" onChange={(employerMatchCap) => patch({ employerMatchCap })} />
        </>
      )}
      <Switch label="Taxed" checked={item.isTaxable} onChange={(isTaxable) => patch({ isTaxable })} />
    </>
  );
}

const CATEGORIES: readonly (readonly [Expense["category"], string])[] = [
  ["housing", "Housing"], ["food", "Food"], ["transportation", "Getting around"], ["healthcare", "Health"], ["insurance", "Insurance"],
  ["discretionary", "Fun and travel"], ["debt", "Debt"], ["taxes", "Property and other tax"], ["other", "Other"],
];

export function SpendingEditor({ item, plan, patch }: EditorProps<Expense>) {
  const oneTime = isOnce(item, plan.settings);
  return (
    <>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <Money
        label={oneTime ? "Amount" : "Amount a year"}
        hint={oneTime ? "In today's dollars" : `In today's dollars, about $${Math.round(item.amount / 12).toLocaleString("en-US")} a month`}
        value={item.amount} onChange={(amount) => patch({ amount })}
      />
      <Dates item={item} plan={plan} patch={patch} />
      {!oneTime && (
        <Percent
          label="Change each year"
          hint="On top of inflation. 0% keeps up with prices · try +2% for healthcare"
          min={-20} max={20}
          value={item.changeMode === "fixedGrowth" ? item.changeRate ?? 0 : 0}
          onChange={(changeRate) => patch(changeRate === 0 ? { changeMode: "none", changeRate: undefined } : { changeMode: "fixedGrowth", changeRate })}
        />
      )}
      <Choice label="Kind" value={item.category} options={CATEGORIES} onChange={(category) => patch({ category })} />
      <Switch label="Must have" description="Nice-to-haves are the first to go when money is short" checked={item.isEssential} onChange={(isEssential) => patch({ isEssential })} />
      <Switch
        label="Can shrink in bad years"
        description="In retirement, a fifth less in years when savings are more than 20% below what the plan expects"
        checked={item.canShrink ?? false}
        onChange={(canShrink) => patch({ canShrink })}
      />
      <Switch label="Rises with inflation" checked={item.currencyMode === "todaysCurrency"} onChange={(on) => patch({ currencyMode: on ? "todaysCurrency" : "actualCurrency" })} />
    </>
  );
}

/** Applies a looked-up rate to an overseas asset. Updates the plan only on success; never throws.
 * `stillCurrent`, when given, is asked again after the wait: a stale answer (the currency, amount
 * or editor changed meanwhile) is not applied. */
// eslint-disable-next-line react-refresh/only-export-components
export async function applyRateLookup(
  item: RealAsset,
  isFuture: boolean,
  patch: (changes: Partial<RealAsset>) => void,
  stillCurrent?: () => boolean,
): Promise<FxRateResult> {
  const code = (item.sourceCurrency ?? "").trim().toUpperCase();
  let result: FxRateResult;
  try {
    result = await lookupUsdRate(code);
  } catch {
    result = { ok: false, error: "Could not look up today's rate — enter it manually" };
  }
  if (!result.ok) return result;
  if (stillCurrent !== undefined && !stillCurrent()) return result;
  const changes: Partial<RealAsset> = {
    sourceCurrency: code,
    conversionRate: result.usdPerUnit,
    convertedOn: result.date,
  };
  if (item.sourceAmount !== undefined) {
    const usd = toUsdEquivalent(item.sourceAmount, result.usdPerUnit);
    if (isFuture) {
      changes.purchasePrice = usd;
      changes.currentValue = usd;
    } else {
      changes.currentValue = usd;
    }
  }
  patch(changes);
  return result;
}

/** What a new local-currency amount changes. Recalculates USD when a rate is set. */
// eslint-disable-next-line react-refresh/only-export-components
export function localAmountChanges(item: RealAsset, nextAmount: number, isFuture: boolean): Partial<RealAsset> {
  const changes: Partial<RealAsset> = { sourceAmount: nextAmount };
  const rate = item.conversionRate ?? 0;
  if (rate > 0) {
    const usd = toUsdEquivalent(nextAmount, rate);
    if (isFuture) {
      changes.purchasePrice = usd;
      changes.currentValue = usd;
    } else {
      changes.currentValue = usd;
    }
  }
  return changes;
}

/** What a manual rate change does. Keeps the USD value in step with the local amount. */
// eslint-disable-next-line react-refresh/only-export-components
export function localRateChanges(item: RealAsset, nextRate: number, isFuture: boolean): Partial<RealAsset> {
  const rate = Math.max(0, nextRate);
  const changes: Partial<RealAsset> = { conversionRate: rate, convertedOn: undefined };
  if (rate > 0 && item.sourceAmount !== undefined) {
    const usd = toUsdEquivalent(item.sourceAmount, rate);
    if (isFuture) {
      changes.purchasePrice = usd;
      changes.currentValue = usd;
    } else {
      changes.currentValue = usd;
    }
  }
  return changes;
}

const RATE_DECIMALS = 10;

const formatRate = (value: number): string => {
  if (!(value > 0)) return "";
  const trimmed = value.toFixed(RATE_DECIMALS).replace(/\.?0+$/, "");
  return trimmed === "0" ? "" : trimmed;
};

function readRate(text: string): number | null {
  const clean = text.replace(/[\s,]/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  return Number(clean);
}

/** A small decimal field for exchange rates, keeping up to six decimal places. */
const RateInput = memo(function RateInput({ label, hint, value, onChange }: {
  label: string; hint?: string; value: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = () => {
    clearTimeout(timer.current);
    const text = pending.current;
    pending.current = null;
    if (text === null) return;
    if (text.trim() === "") {
      onChange(0);
      return;
    }
    const parsed = readRate(text);
    if (parsed === null) return;
    const next = Math.min(1_000_000, Math.max(0, parsed));
    if (next !== value) onChange(next);
  };
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });
  useEffect(() => () => commitRef.current(), []);

  return (
    <Field label={label} hint={hint}>
      <input
        className="pmw-input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={draft ?? formatRate(value)}
        onChange={(event) => {
          setDraft(event.target.value);
          pending.current = event.target.value;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => commitRef.current(), 350);
        }}
        onBlur={() => { commit(); setDraft(null); }}
        onKeyDown={(event) => { if (event.key === "Enter") commit(); }}
      />
    </Field>
  );
});

/** Local-currency entry, rate lookup and a plain confirmation of what the plan stores. */
const LocalCurrencyEditor = memo(function LocalCurrencyEditor({ item, isFuture, patch }: {
  item: RealAsset; isFuture: boolean; patch: (changes: Partial<RealAsset>) => void;
}) {
  const currentCode = item.sourceCurrency ?? "INR";
  const known = COMMON_CURRENCIES.some((entry) => entry.code === currentCode);
  const [customOpen, setCustomOpen] = useState(() => !COMMON_CURRENCIES.some((entry) => entry.code === currentCode));
  const [customCode, setCustomCode] = useState(() => (COMMON_CURRENCIES.some((entry) => entry.code === currentCode) ? "" : currentCode));
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  // A lookup applies only while it is still the latest word: changing the currency, amount or rate,
  // starting another lookup, or leaving this editor makes an in-flight answer stale.
  const lookupToken = useRef(0);
  const activeLookup = useRef(0);
  const prevCode = useRef(currentCode);
  useEffect(() => () => { lookupToken.current += 1; activeLookup.current += 1; }, []);
  useEffect(() => {
    if (prevCode.current === currentCode) return;
    prevCode.current = currentCode;
    lookupToken.current += 1;
    const isKnown = COMMON_CURRENCIES.some((entry) => entry.code === currentCode);
    setCustomOpen(!isKnown);
    if (!isKnown) setCustomCode(currentCode);
  }, [currentCode]);

  const activeCode = customOpen ? customCode : currentCode;
  const codeLabel = activeCode.length === 3 ? activeCode : (currentCode || "local currency");
  const selectValue = customOpen || !known ? "OTHER" : currentCode;
  const usdValue = isFuture ? (item.purchasePrice || item.currentValue) : item.currentValue;

  const selectCurrency = (value: string) => {
    lookupToken.current += 1;
    setLookupError(null);
    if (value === "OTHER") {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    if (value !== item.sourceCurrency) patch({ sourceCurrency: value, conversionRate: undefined, convertedOn: undefined });
  };

  const changeCustomCode = (raw: string) => {
    const next = raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    setCustomCode(next);
    lookupToken.current += 1;
    setLookupError(null);
    if (next.length === 3 && next !== item.sourceCurrency) patch({ sourceCurrency: next, conversionRate: undefined, convertedOn: undefined });
  };

  const changeAmount = (value: number | undefined) => {
    lookupToken.current += 1;
    setLookupError(null);
    patch(localAmountChanges(item, value ?? 0, isFuture));
  };

  const changeRate = (value: number) => {
    lookupToken.current += 1;
    setLookupError(null);
    patch(localRateChanges(item, value, isFuture));
  };

  const lookUp = async () => {
    const lookupCode = activeCode.length === 3 ? activeCode : "";
    const token = ++lookupToken.current;
    activeLookup.current = token;
    const stillCurrent = () => lookupToken.current === token;
    setLookingUp(true);
    setLookupError(null);
    try {
      const result = await applyRateLookup({ ...item, sourceCurrency: lookupCode }, isFuture, patch, stillCurrent);
      if (!stillCurrent()) return;
      if (!result.ok) setLookupError(result.error);
    } catch {
      if (stillCurrent()) setLookupError("Could not look up today's rate — enter it manually");
    } finally {
      if (activeLookup.current === token) setLookingUp(false);
    }
  };

  return (
    <>
      <Field label="Currency">
        <select className="pmw-input" value={selectValue} onChange={(event) => selectCurrency(event.target.value)}>
          {COMMON_CURRENCIES.map((entry) => <option key={entry.code} value={entry.code}>{`${entry.code} — ${entry.name}`}</option>)}
          <option value="OTHER">Other currency…</option>
        </select>
      </Field>
      {customOpen && (
        <Field label="Currency code" hint="Three letters, such as VND">
          <input className="pmw-input" type="text" maxLength={3} value={customCode} onChange={(event) => changeCustomCode(event.target.value)} />
        </Field>
      )}
      <Field label={`Amount in ${codeLabel}`}>
        <NumberInput grouped min={0} value={item.sourceAmount ?? 0} onChange={changeAmount} />
      </Field>
      <RateInput
        label={`Rate (USD per 1 ${codeLabel})`}
        hint="Today's rate is a snapshot. Enter your own if you prefer"
        value={item.conversionRate ?? 0}
        onChange={changeRate}
      />
      {HAS_ACCOUNTS && (
        <div className="pmw-actions">
          <Button size="sm" onClick={lookUp} disabled={lookingUp}>{lookingUp ? "Looking up…" : "Look up today's rate"}</Button>
        </div>
      )}
      {lookupError && <p className="pmw-small" role="alert">{lookupError}</p>}
      <p className="pmw-small">
        {`Stored in plan as ${formatFullCurrency(usdValue)} USD${item.convertedOn ? ` (rate on ${item.convertedOn})` : ""}. No ongoing FX drift is tracked. ${HAS_ACCOUNTS ? "Rate lookup fetches public exchange rates only; nothing personal is sent." : "Enter today's rate manually — this public site never contacts any server."}`}
      </p>
    </>
  );
});

export function AssetEditor({ item, plan, patch }: EditorProps<RealAsset>) {
  const { settings } = plan;
  const isFuture = item.purchaseYear > settings.currentYear;
  const ageOf = (year: number) => settings.currentAge + year - settings.currentYear;
  const yearOf = (age: number) => settings.currentYear + Math.round(age) - settings.currentAge;
  const lastPlanYear = settings.currentYear + Math.max(0, settings.maxAge - settings.currentAge);
  const showCurrency = item.assetType === "overseas" || item.sourceCurrency !== undefined;
  const localCurrency = item.sourceCurrency !== undefined;
  const sellMinAge = ageOf(Math.max(settings.currentYear, item.purchaseYear));
  const setFuturePurchaseYear = (nextYear: number): Partial<RealAsset> => ({
    purchaseYear: nextYear,
    ...(item.sellYear !== undefined && item.sellYear < nextYear ? { sellYear: nextYear } : {}),
  });
  return (
    <>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <Choice label="Kind" value={item.assetType} options={[["house", "Home"], ["overseas", "Overseas property / asset"], ["car", "Car"], ["other", "Something else"]]} onChange={(assetType) => patch({ assetType })} />
      <Field label="When you buy it">
        <Segmented
          ariaLabel="When you buy it"
          value={isFuture ? "later" : "own"}
          options={[{ value: "own", label: "Already own it" }, { value: "later", label: "Buy later" }]}
          onChange={(mode) => {
            if (mode === "own") {
              if (!isFuture) return;
              patch({
                purchaseYear: settings.currentYear,
                ...(item.currentValue === 0 && item.purchasePrice > 0 ? { currentValue: item.purchasePrice } : {}),
              });
              return;
            }
            if (isFuture) return;
            const nextPurchaseYear = Math.min(lastPlanYear, Math.max(settings.currentYear + 1, eventYear("retirement", settings)));
            // No year left in the plan to buy in (already at the last age): Buy later cannot apply.
            if (nextPurchaseYear <= settings.currentYear) return;
            patch({
              purchaseYear: nextPurchaseYear,
              ...(item.purchasePrice === 0 && item.currentValue > 0 ? { purchasePrice: item.currentValue } : {}),
              ...(item.sellYear !== undefined && item.sellYear < nextPurchaseYear ? { sellYear: nextPurchaseYear } : {}),
            });
          }}
        />
      </Field>
      {isFuture && (
        <Field label="Buy at age" hint={`In ${item.purchaseYear}`}>
          <NumberInput
            min={settings.currentAge + 1} max={settings.maxAge} value={ageOf(item.purchaseYear)}
            onChange={(age) => { if (age !== undefined) patch(setFuturePurchaseYear(yearOf(age))); }}
          />
        </Field>
      )}
      {showCurrency && (
        <Field label="Enter worth in">
          <Segmented
            ariaLabel="Enter worth in"
            value={localCurrency ? "local" : "usd"}
            options={[{ value: "usd", label: "US dollars ($)" }, { value: "local", label: "Local currency → USD" }]}
            onChange={(mode) => {
              if (mode === "usd") {
                if (!localCurrency) return;
                patch({ sourceCurrency: undefined, sourceAmount: undefined, conversionRate: undefined, convertedOn: undefined });
              } else {
                if (localCurrency) return;
                patch({ sourceCurrency: "INR" });
              }
            }}
          />
        </Field>
      )}
      {localCurrency ? (
        <LocalCurrencyEditor item={item} isFuture={isFuture} patch={patch} />
      ) : isFuture ? (
        <Money label="Price (today's $)" value={item.purchasePrice || item.currentValue} onChange={(purchasePrice) => patch({ purchasePrice, currentValue: purchasePrice })} />
      ) : (
        <Money label="Worth today" value={item.currentValue} onChange={(currentValue) => patch({ currentValue })} />
      )}
      {isFuture && <p className="pmw-small">Paid in full from your savings that year. A new loan for it can't be added yet.</p>}
      <Percent label="Grows a year" hint="Before inflation. A car loses value, so use a minus" min={-50} max={20} value={item.growthRate} onChange={(growthRate) => patch({ growthRate })} />
      <OptionalNumber
        label="Sell at age"
        min={sellMinAge} max={settings.maxAge}
        value={item.sellYear === undefined ? undefined : ageOf(item.sellYear)}
        placeholder="Keep it"
        hint={item.sellYear !== undefined ? `In ${item.sellYear}` : undefined}
        onChange={(age) => patch({ sellYear: age === undefined ? undefined : yearOf(age) })}
      />
      {isFuture ? (
        <Field label="Cost of selling" hint="Agent and closing costs, as a share of the price">
          <NumberInput suffix="%" min={0} max={30} value={item.saleCostPercent ?? 0} onChange={(saleCostPercent) => patch({ saleCostPercent: saleCostPercent ?? 0 })} />
        </Field>
      ) : (item.sellYear !== undefined || settings.sellHouseIfNeeded) && (
        <>
          <Money label="What you paid for it" hint={item.assetType === "house" ? "With improvements. Up to $250,000 of gain is free of tax, $500,000 for a couple" : "Any gain above this is taxed"} value={item.purchasePrice} onChange={(purchasePrice) => patch({ purchasePrice })} />
          <Field label="Cost of selling" hint="Agent and closing costs, as a share of the price">
            <NumberInput suffix="%" min={0} max={30} value={item.saleCostPercent ?? 0} onChange={(saleCostPercent) => patch({ saleCostPercent: saleCostPercent ?? 0 })} />
          </Field>
        </>
      )}
    </>
  );
}

const LOANS: readonly (readonly [Liability["liabilityType"], string])[] = [
  ["mortgage", "Home loan"], ["studentLoan", "Student loan"], ["carLoan", "Car loan"], ["creditCard", "Credit card"], ["other", "Other"],
];

export function DebtEditor({ item, plan, patch }: EditorProps<Liability>) {
  const interest = (item.currentBalance * item.interestRate) / 12;
  const payoff = loanPayoffSummary(item, plan.settings, plan);
  // A loan owed today is for something owned today. One that is already tied to a later purchase still shows it.
  const things = plan.realAssets.filter((asset) => asset.purchaseYear <= plan.settings.currentYear || asset.id === item.linkedAssetId);
  // The payment field already warns when it doesn't cover interest; only a sale payoff is worth repeating here.
  const insufficient = item.monthlyPayment <= interest && item.currentBalance > 0;
  const payoffHint = insufficient && !payoff?.startsWith("Paid off when sold")
    ? "When it runs out"
    : payoff ?? "When it runs out";
  return (
    <>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <Choice label="Kind" value={item.liabilityType} options={LOANS} onChange={(liabilityType) => patch({ liabilityType })} />
      <Money label="Still owed" value={item.currentBalance} onChange={(currentBalance) => patch({ currentBalance })} />
      <Percent label="Interest a year" value={item.interestRate} onChange={(interestRate) => patch({ interestRate })} />
      <Money
        label="Payment a month"
        hint={item.monthlyPayment <= interest && item.currentBalance > 0
          ? `This doesn't cover the interest of $${Math.ceil(interest).toLocaleString("en-US")}, so the debt grows`
          : "Interest and principal. Leave it out of your spending"}
        value={item.monthlyPayment} onChange={(monthlyPayment) => patch({ monthlyPayment })}
      />
      <OptionalNumber label="Pay off the rest in" hint={payoffHint} min={plan.settings.currentYear} max={2200} value={item.payoffYear} placeholder="When it runs out" onChange={(payoffYear) => patch({ payoffYear })} />
      {things.length > 0 && (
        <Choice
          label="It paid for" hint="The loan is paid off when that is sold" value={item.linkedAssetId ?? ""}
          options={[["", "Nothing in particular"], ...things.map((asset) => [asset.id, asset.name] as const)]}
          onChange={(id) => patch({ linkedAssetId: id || undefined })}
        />
      )}
    </>
  );
}

export function RuleEditor({ item, plan, patch }: EditorProps<CashFlowPriority>) {
  const { settings } = plan;
  const accounts = [["", "Pick an account"], ...plan.accounts.map((account) => [account.id, account.accountName] as const)] as readonly (readonly [string, string])[];
  const draws = item.action === "withdraw";
  const forPartner = isCouple(plan) && plan.accounts.some((account) => account.id === item.targetAccountId && account.owner === "partner");
  const share = item.contributionType.startsWith("percent");
  const ageOf = (year: number) => settings.currentAge + year - settings.currentYear;
  const yearOf = (age: number) => settings.currentYear + Math.round(age) - settings.currentAge;
  const resolvedStartYear = datedYears(item, settings).startYear;
  const resolvedEndYear = datedYears(item, settings).endYear;
  const start = startChoiceOf(item, settings);
  const end = endChoiceOf(item, settings);
  return (
    <>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <Choice label="What it does" value={draws ? "withdraw" : "saveToAccount"} options={[["saveToAccount", "Saves while you work"], ["withdraw", "Sets which savings are used first"]]} onChange={(action) => patch({ action })} />
      {draws ? (
        <>
          <Choice label="Account" value={item.drawdownAccountId ?? ""} options={accounts} onChange={(drawdownAccountId) => patch({ drawdownAccountId })} />
          <Field label="Place in the order" hint="1 is used first"><NumberInput min={1} max={99} value={item.drawdownPriority ?? 1} onChange={(next) => next !== undefined && patch({ drawdownPriority: Math.round(next) })} /></Field>
        </>
      ) : (
        <>
          <Choice label="Into" value={item.targetAccountId ?? ""} options={accounts} onChange={(targetAccountId) => patch({ targetAccountId })} />
          <Choice
            label="How much" value={share ? "share" : item.contributionType === "amountInActualCurrency" ? "fixed" : "amount"}
            options={[["share", "A share of all pay"], ["amount", "An amount that rises with inflation"], ["fixed", "The same amount every year"]]}
            onChange={(kind) => patch({ contributionType: kind === "share" ? "percentOfEarnings" : kind === "amount" ? "amountInTodaysCurrency" : "amountInActualCurrency" })}
          />
          <Field label={share ? "Share" : "Amount a year"}>
            <NumberInput prefix={share ? undefined : "$"} suffix={share ? "%" : undefined} min={0} max={share ? 100 : undefined} value={item.contributionAmount} onChange={(next) => patch({ contributionAmount: next ?? 0 })} />
          </Field>
          <div className="pmw-field-grid">
            <Choice<StartChoice>
              label="Starts" value={start}
              options={startChoices(plan)}
              onChange={(next) => patch(startChanges(item, settings, next))}
            />
            <Choice<EndChoice>
              label="Ends" value={end}
              options={endChoices(plan)}
              onChange={(next) => patch(endChanges(item, settings, next))}
            />
          </div>
          <div className="pmw-field-grid">
            <Field label="Start age" hint={`In ${resolvedStartYear}`}>
              <NumberInput
                min={0} max={120} value={ageOf(resolvedStartYear)}
                onChange={(next) => {
                  if (next === undefined) return;
                  const nextStartYear = yearOf(next);
                  patch({
                    ...(item.startEvent === undefined ? {} : { startEvent: undefined }),
                    ...(item.startMilestoneId === undefined ? {} : { startMilestoneId: undefined }),
                    startYear: nextStartYear,
                    ...(resolvedEndYear !== undefined && nextStartYear > resolvedEndYear
                      ? {
                          ...(item.endEvent === undefined ? {} : { endEvent: undefined }),
                          ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                          endYear: nextStartYear,
                        }
                      : {}),
                  });
                }}
              />
            </Field>
            <Field label="Last age" hint={resolvedEndYear === undefined ? `Stops automatically when you ${forPartner ? "have both retired" : "retire"}` : `In ${resolvedEndYear}`}>
              <NumberInput
                optional min={ageOf(resolvedStartYear)} max={120} value={resolvedEndYear === undefined ? undefined : ageOf(resolvedEndYear)}
                placeholder={forPartner ? "Until both retire" : "Until you retire"}
                onChange={(next) => {
                  const clearing = {
                    ...(item.endEvent === undefined ? {} : { endEvent: undefined }),
                    ...(item.endMilestoneId === undefined ? {} : { endMilestoneId: undefined }),
                  };
                  if (next === undefined) patch({ ...clearing, endYear: undefined });
                  else patch({ ...clearing, endYear: Math.max(resolvedStartYear, yearOf(next)) });
                }}
              />
            </Field>
          </div>
          <Field label="Place in the order" hint="1 is filled first"><NumberInput min={1} max={99} value={item.priority} onChange={(next) => next !== undefined && patch({ priority: Math.round(next) })} /></Field>
        </>
      )}
    </>
  );
}
