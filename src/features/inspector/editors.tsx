import { claimingFactor, datedYears, eventYear, loanPayoffSummary } from "../../engine";
import type {
  AccountType, CashFlowPriority, DefinedContributionAccount, Expense, IncomeSource, Liability, PlanData, PlanEvent, PlanSettings, RealAsset,
} from "../../types";
import { Field, NumberInput, Segmented, Switch } from "../../ui/components";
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

export function AssetEditor({ item, plan, patch }: EditorProps<RealAsset>) {
  return (
    <>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <Choice label="Kind" value={item.assetType} options={[["house", "Home"], ["car", "Car"], ["other", "Something else"]]} onChange={(assetType) => patch({ assetType })} />
      <Money label="Worth today" value={item.currentValue} onChange={(currentValue) => patch({ currentValue })} />
      <Percent label="Grows a year" hint="Before inflation. A car loses value, so use a minus" min={-50} max={20} value={item.growthRate} onChange={(growthRate) => patch({ growthRate })} />
      <OptionalNumber label="Sell it in" min={plan.settings.currentYear} max={2200} value={item.sellYear} placeholder="Keep it" onChange={(sellYear) => patch({ sellYear })} />
      {(item.sellYear !== undefined || plan.settings.sellHouseIfNeeded) && (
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
      {plan.realAssets.length > 0 && (
        <Choice
          label="It paid for" hint="The loan is paid off when that is sold" value={item.linkedAssetId ?? ""}
          options={[["", "Nothing in particular"], ...plan.realAssets.map((asset) => [asset.id, asset.name] as const)]}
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
            <Field label="Last age" hint={resolvedEndYear === undefined ? "Stops automatically when you retire" : `In ${resolvedEndYear}`}>
              <NumberInput
                optional min={ageOf(resolvedStartYear)} max={120} value={resolvedEndYear === undefined ? undefined : ageOf(resolvedEndYear)}
                placeholder="Until you retire"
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
