import type { DefinedContributionAccount, PlanData, PlanEvent, PlanSettings } from "../types";

/** The brokerage account that receives leftover money when the plan has none of its own. */
export const LEFTOVER_ACCOUNT_ID = "leftover-brokerage";

/** The year the partner retires. Without a partner retirement age, they retire the same year you do. */
export function partnerRetirementYear(settings: PlanSettings): number {
  if (settings.partnerAge !== undefined && settings.partnerRetirementAge !== undefined) {
    return settings.currentYear + settings.partnerRetirementAge - settings.partnerAge;
  }
  return eventYear("retirement", settings);
}

/** The year a named milestone falls in, at an age of the plan owner. Missing means no such milestone. */
export function milestoneYear(milestoneId: string, settings: PlanSettings): number | undefined {
  const milestone = settings.milestones?.find((item) => item.id === milestoneId);
  return milestone ? settings.currentYear + milestone.age - settings.currentAge : undefined;
}

export function eventYear(event: PlanEvent, settings: PlanSettings): number {
  if (event === "partnerRetirement") return partnerRetirementYear(settings);
  const age = event === "retirement" ? settings.retirementAge ?? 65 : 65;
  return settings.currentYear + age - settings.currentAge;
}

/** Turns dates that follow an event or a named milestone into years. */
export function datedYears(
  item: {
    startYear: number;
    endYear?: number;
    startEvent?: PlanEvent;
    endEvent?: PlanEvent;
    startMilestoneId?: string;
    endMilestoneId?: string;
  },
  settings: PlanSettings,
): { startYear: number; endYear?: number } {
  const milestoneStart = item.startMilestoneId === undefined ? undefined : milestoneYear(item.startMilestoneId, settings);
  const milestoneEnd = item.endMilestoneId === undefined ? undefined : milestoneYear(item.endMilestoneId, settings);
  return {
    startYear: milestoneStart ?? (item.startEvent ? eventYear(item.startEvent, settings) : item.startYear),
    endYear: milestoneEnd !== undefined ? milestoneEnd - 1 : item.endEvent ? eventYear(item.endEvent, settings) - 1 : item.endYear,
  };
}

/** Receives Roth conversions when the plan has no Roth IRA. */
export const CONVERTED_ACCOUNT_ID = "converted-roth";

const ADDED_NAMES: Record<string, string> = { [LEFTOVER_ACCOUNT_ID]: "Leftover money, invested", [CONVERTED_ACCOUNT_ID]: "Roth from conversions" };

function addedAccount(id: string, accountType: "AfterTax" | "RothIRA"): DefinedContributionAccount {
  return {
    id,
    accountType,
    accountName: ADDED_NAMES[id],
    owner: "me",
    startingBalance: 0,
    costBasis: 0,
    growthRateMode: "planDefault",
    bondAllocationMode: "planDefault",
    allowWithdrawals: "always",
    displayAsLiquid: "always",
    earlyWithdrawalPenaltyEnabled: false,
    isRoth: accountType === "RothIRA",
    allowRothConversion: false,
    seppEnabled: false,
    rmdType: "none",
  };
}

/** Converted money goes into a Roth IRA. */
export const takesConversions = (account: DefinedContributionAccount): boolean => account.accountType === "RothIRA";

/** Works out what the plan leaves open, so that the yearly run only sees years and accounts. */
export function preparePlan(plan: PlanData): PlanData {
  const { settings } = plan;
  const followsMoment = <T extends {
    startEvent?: PlanEvent;
    endEvent?: PlanEvent;
    startMilestoneId?: string;
    endMilestoneId?: string;
  }>(item: T): boolean =>
    Boolean(item.startEvent || item.endEvent || item.startMilestoneId || item.endMilestoneId);
  const dated = <T extends
    | PlanData["income"][number]
    | PlanData["expenses"][number]
    | PlanData["cashFlowPriorities"][number]
  >(items: T[]): T[] =>
    items.some(followsMoment)
      ? items.map((item) => ({ ...item, ...datedYears(item, settings) }))
      : items;
  const needsAccount = settings.surplus === "brokerage"
    && !plan.accounts.some((account) => account.accountType === "AfterTax" && !account.isRoth);
  const needsRoth = settings.conversion !== undefined && settings.conversion.amount > 0 && !plan.accounts.some(takesConversions);
  const added = [
    ...(needsAccount ? [addedAccount(LEFTOVER_ACCOUNT_ID, "AfterTax")] : []),
    ...(needsRoth ? [addedAccount(CONVERTED_ACCOUNT_ID, "RothIRA")] : []),
  ];
  return {
    ...plan,
    income: dated(plan.income),
    expenses: dated(plan.expenses),
    cashFlowPriorities: dated(plan.cashFlowPriorities),
    accounts: added.length > 0 ? [...plan.accounts, ...added] : plan.accounts,
  };
}
