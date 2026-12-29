import { HAS_ACCOUNTS } from "../edition";
import type { IconName } from "../ui/components";

export type PageId =
  | "home" | "plan" | "you" | "income" | "spending" | "accounts" | "property" | "saving" | "assumptions" | "milestones" | "abroad"
  | "cash-flow" | "stress-test"
  | "taxes" | "roth" | "health" | "gains" | "withdrawals" | "estate"
  | "what-if" | "compare" | "reports"
  | "plans" | "account" | "help" | "more";

export interface PageInfo {
  id: PageId;
  title: string;
  /** Section it belongs to. Breadcrumbs and the highlighted menu entry follow from this. */
  parent?: PageId;
  icon?: IconName;
}

export const PAGES: Record<PageId, PageInfo> = {
  home: { id: "home", title: "Home", icon: "home" },
  plan: { id: "plan", title: "Plan", icon: "plan" },
  you: { id: "you", title: "You and timeline", parent: "plan" },
  income: { id: "income", title: "Income", parent: "plan" },
  spending: { id: "spending", title: "Spending", parent: "plan" },
  accounts: { id: "accounts", title: "Accounts", parent: "plan" },
  property: { id: "property", title: "Home and debts", parent: "plan" },
  saving: { id: "saving", title: "Saving", parent: "plan" },
  assumptions: { id: "assumptions", title: "Assumptions", parent: "plan" },
  milestones: { id: "milestones", title: "Milestones", parent: "plan" },
  abroad: { id: "abroad", title: "Life abroad", parent: "plan" },
  "cash-flow": { id: "cash-flow", title: "Cash flow", icon: "cash" },
  "stress-test": { id: "stress-test", title: "Stress test", icon: "test" },
  taxes: { id: "taxes", title: "Taxes", icon: "tax" },
  roth: { id: "roth", title: "Roth conversions", parent: "taxes" },
  health: { id: "health", title: "Health coverage", parent: "taxes" },
  gains: { id: "gains", title: "Capital gains", parent: "taxes" },
  withdrawals: { id: "withdrawals", title: "Withdrawals", icon: "draw" },
  estate: { id: "estate", title: "Estate", icon: "estate" },
  "what-if": { id: "what-if", title: "What if", icon: "whatif" },
  compare: { id: "compare", title: "Compare", icon: "compare" },
  reports: { id: "reports", title: "Reports", icon: "report" },
  plans: { id: "plans", title: "Your plans" },
  account: { id: "account", title: HAS_ACCOUNTS ? "Account and settings" : "Settings", icon: "person" },
  help: { id: "help", title: "Help and guides", icon: "help" },
  more: { id: "more", title: "More", icon: "more" },
};

/** The parts of a plan, in the order people think about them. */
export const PLAN_PAGES = ["plan", "you", "income", "spending", "accounts", "property", "saving", "assumptions", "milestones", "abroad"] as const satisfies readonly PageId[];

/** Pages before the app itself, without its menu. */
export type EntryId = "welcome" | "start" | "sign-in" | "sign-up" | "forgot";
const ENTRIES: readonly string[] = (HAS_ACCOUNTS ? ["welcome", "start", "sign-in", "sign-up", "forgot"] : ["welcome", "start"]) satisfies readonly EntryId[];

export function entryFromPath(path: string): EntryId | null {
  return ENTRIES.includes(path) ? (path as EntryId) : null;
}

export const NAV_GROUPS: readonly { label: string; pages: readonly PageId[] }[] = [
  { label: "", pages: ["home", "plan"] },
  { label: "Look ahead", pages: ["cash-flow", "stress-test"] },
  { label: "Improve", pages: ["taxes", "withdrawals", "estate"] },
  { label: "Decide", pages: ["what-if", "compare", "reports"] },
];

/** The bottom bar on a phone. Everything else is under More. */
export const PHONE_NAV: readonly PageId[] = ["home", "plan", "cash-flow", "stress-test", "more"];

/** A guide has its own address under Help, such as help/roth. */
export function guideFromPath(path: string): string {
  return path.startsWith("help/") ? path.slice("help/".length) : "";
}

export function pageFromPath(path: string): PageId {
  const page = path.split("/")[0];
  return page in PAGES ? (page as PageId) : "home";
}

/** The menu entry that a page lights up. */
export function sectionOf(page: PageId): PageId {
  return PAGES[page].parent ?? page;
}

export function phoneSectionOf(page: PageId): PageId {
  const section = sectionOf(page);
  return PHONE_NAV.includes(section) ? section : "more";
}

/** From the section down to the page itself. The plan's name comes before these. */
export function crumbsOf(page: PageId): PageInfo[] {
  const info = PAGES[page];
  return info.parent ? [PAGES[info.parent], info] : [info];
}
