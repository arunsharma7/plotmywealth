import { claimingFactor, datedYears, eventYear, loanPayoffSummary } from "../../engine";
import type {
  AccountType, CashFlowPriority, DefinedContributionAccount, Expense, IncomeSource, Liability, PlanData, PlanEvent, RealAsset,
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

const isOnce = (item: Pick<IncomeSource | Expense, "startYear" | "endYear" | "startEvent" | "endEvent">): boolean =>
  !item.startEvent && !item.endEvent && item.endYear !== undefined && item.endYear === item.startYear;

/** Start and end. Each can be a year, or an event that it then follows. */
function Dates({ item, plan, patch }: EditorProps<IncomeSource | Expense>) {
  const { settings } = plan;
  type Start = "now" | "year" | PlanEvent;
  type End = "never" | "year" | PlanEvent;
  const oneTime = isOnce(item);
  const isPartner = "owner" in item && item.owner === "partner" && settings.partnerAge !== undefined;
  const baseAge = isPartner ? settings.partnerAge! : settings.currentAge;
  const ageOf = (year: number) => baseAge + year - settings.currentYear;
  const yearOf = (age: number) => settings.currentYear + Math.round(age) - baseAge;
  const resolvedStartYear = datedYears(item, settings).startYear;
  const resolvedEndYear = datedYears(item, settings).endYear;
  const start: Start = item.startEvent ?? (item.startYear <= settings.currentYear ? "now" : "year");
  const end: End = item.endEvent ?? (item.endYear === undefined ? "never" : "year");
  const setStart = (nextStartYear: number) => patch({
    startYear: nextStartYear,
    ...(resolvedEndYear !== undefined && nextStartYear > resolvedEndYear ? { endEvent: undefined, endYear: nextStartYear } : {}),
  });
  const setEnd = (nextEndYear: number) => patch({ endYear: Math.max(resolvedStartYear, nextEndYear) });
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
              patch({ startEvent: undefined, endEvent: undefined, startYear: year, endYear: year, changeMode: "none", changeRate: undefined });
            } else {
              patch({ endEvent: undefined, endYear: undefined });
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
            <Choice<Start>
              label="Starts" value={start}
              options={[["now", "Now"], ["retirement", "When you retire"], ["medicare", "At 65, with Medicare"], ["year", "At an age"]]}
              onChange={(next) => {
                if (next === "retirement" || next === "medicare") {
                  patch({ startEvent: next });
                  return;
                }
                const nextStartYear = next === "now" ? settings.currentYear : Math.max(item.startYear, settings.currentYear + 1);
                patch({
                  startEvent: undefined,
                  startYear: nextStartYear,
                  ...(resolvedEndYear !== undefined && nextStartYear > resolvedEndYear ? { endEvent: undefined, endYear: nextStartYear } : {}),
                });
              }}
            />
            <Choice<End>
              label="Ends" value={end}
              options={[["never", "Never"], ["retirement", "When you retire"], ["medicare", "At 65, with Medicare"], ["year", "Through an age"]]}
              onChange={(next) => {
                if (next === "retirement" || next === "medicare") patch({ endEvent: next });
                else if (next === "never") patch({ endEvent: undefined, endYear: undefined });
                else patch({ endEvent: undefined, endYear: Math.max(resolvedStartYear, item.endYear ?? eventYear("retirement", settings)) });
              }}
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
  const oneTime = isOnce(item);
  const firstAge = item.owner === "partner" ? settings.partnerAge ?? settings.currentAge : settings.currentAge;
  const claimAge = Math.min(70, Math.max(62, firstAge + item.startYear - settings.currentYear));
  return (
    <>
      <Choice
        label="Kind" value={item.incomeType} options={Object.entries(INCOME_LABELS) as [IncomeSource["incomeType"], string][]}
        onChange={(incomeType) => patch({
          incomeType,
          ...(incomeType === "socialSecurity"
            ? { startEvent: undefined, endEvent: undefined, endYear: undefined, changeMode: "none", startYear: settings.currentYear + Math.max(0, 67 - firstAge) }
            : incomeType === "salary" ? { endEvent: "retirement" } : {}),
        })}
      />
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      {isCouple(plan) && <Choice label="Whose it is" value={item.owner} options={ownerOptions(false) as readonly (readonly ["me" | "partner", string])[]} onChange={(owner) => patch({ owner })} />}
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
  const oneTime = isOnce(item);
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
            <Field label="Start age" hint={`In ${item.startYear}`}>
              <NumberInput
                min={0} max={120} value={ageOf(item.startYear)}
                onChange={(next) => {
                  if (next === undefined) return;
                  const nextStartYear = yearOf(next);
                  patch({
                    startYear: nextStartYear,
                    ...(item.endYear !== undefined && nextStartYear > item.endYear ? { endYear: nextStartYear } : {}),
                  });
                }}
              />
            </Field>
            <Field label="Last age" hint={item.endYear === undefined ? "Stops automatically when you retire" : `In ${item.endYear}`}>
              <NumberInput
                optional min={ageOf(item.startYear)} max={120} value={item.endYear === undefined ? undefined : ageOf(item.endYear)}
                placeholder="Until you retire"
                onChange={(next) => next === undefined
                  ? patch({ endYear: undefined })
                  : patch({ endYear: Math.max(item.startYear, yearOf(next)) })}
              />
            </Field>
          </div>
          <Field label="Place in the order" hint="1 is filled first"><NumberInput min={1} max={99} value={item.priority} onChange={(next) => next !== undefined && patch({ priority: Math.round(next) })} /></Field>
        </>
      )}
    </>
  );
}
