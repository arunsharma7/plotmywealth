import { HAS_ACCOUNTS } from "../../edition";
import { claimingFactor, RULES_2027 } from "../../engine";
import { formatFullCurrency } from "../../ui/charts";
import { DATA_CREDIT, DATA_NOTE, OPENING_WORDS, TESTED_AGAINST } from "../markets";
import type { PageId } from "../pages";

export interface Guide {
  id: string;
  title: string;
  summary: string;
  /** Other words that people search for. */
  keywords: string;
  parts: readonly { title: string; text: string }[];
  next: readonly { label: string; page: PageId }[];
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const { health, limits, estate } = RULES_2027;
const creditTop = health.povertyLine.first * 4;

/** Short on purpose: what to know, and where in the app to try it. Every figure comes from the rules the app uses. */
export const GUIDES: readonly Guide[] = [
  {
    id: "answer",
    title: "Read your answer",
    summary: "What “3 of 4 scenarios” means, and how much is enough",
    keywords: "success rate monte carlo chance probability futures scenarios simulation 95",
    parts: [
      { title: "What the number is", text: `The app runs your plan through ${TESTED_AGAINST}, some kind and some harsh. The answer is how many of them your money gets through to the last age in your plan.` },
      { title: "How much is enough", text: "There is no official line, so it's your choice. A lower number doesn't mean ruin: it means that you would have to change something along the way, such as spending less for a few years. A number near 100 can mean that you could spend more, or stop sooner." },
      { title: "What it can't know", text: "It doesn't know your health, new laws or how you'd react to a crash. Two plans that differ by 3 in 100 or less are too close to call." },
      { title: "What to do with it", text: "Look at what moves it most on the Stress test page, then try that on What if. One more year of work or a little less spending often does more than a better return." },
    ],
    next: [{ label: "Stress test", page: "stress-test" }, { label: "What if", page: "what-if" }],
  },
  {
    id: "openings",
    title: "How retirement can begin",
    summary: "Four kinds of start, and why the first ten years count most",
    keywords: "futures scenarios regime definitions bear bull crash slump inflation sequence risk 1929 1973 2000 stress",
    parts: [
      { title: "Why ten years", text: "Early in retirement your savings are at their largest and have to last longest. Money you take out after a fall isn't there when markets recover, so a bad first ten years hurts more than the same years later on." },
      ...(["inflation", "slump", "bull", "ordinary"] as const).map((id) => ({ title: OPENING_WORDS[id].name, text: `${OPENING_WORDS[id].rule}.` })),
      { title: "How a scenario is sorted", text: "The rules are tried in this order, and the first that fits wins. They look at the first ten years after work ends, after inflation, as markets really were. What you own doesn't change the groups, only how you come through them." },
      { title: "What to do with it", text: "Look for the start that hurts your plan most on the Stress test page. For a crash, it helps to be able to spend less for a few years. For inflation, look at income that rises with prices, such as a later start of Social Security." },
      { title: "Where the years come from", text: `${DATA_CREDIT} ${DATA_NOTE}` },
    ],
    next: [{ label: "Stress test", page: "stress-test" }, { label: "What if", page: "what-if" }],
  },
  {
    id: "before-65",
    title: "Stop work before 65",
    summary: "Health coverage, penalties and which savings to use",
    keywords: "early retirement aca obamacare marketplace premium subsidy 59 penalty fire",
    parts: [
      { title: "Health coverage is the big one", text: `Medicare starts at 65. Until then you buy your own. A tax credit pays part of it while your income stays under four times the poverty line, which is ${formatFullCurrency(creditTop)} for one person in 2027. One dollar over it, and the credit is gone.` },
      { title: "Income is not the same as spending", text: "Money from cash or from a Roth adds nothing to that income. From a brokerage account only the gain counts. A 401(k) counts in full." },
      { title: "Early money can cost a penalty", text: "Taking money out of a 401(k) or IRA before 59½ usually adds a 10% penalty. What you paid into a Roth IRA can come out at any age. The plan uses money without a penalty first." },
      { title: "Use the price for the age you stop", text: "The same insurance costs about twice as much at 60 as at 40. Enter the price for the age you stop, not today's." },
    ],
    next: [{ label: "Health coverage", page: "health" }, { label: "Withdrawals", page: "withdrawals" }],
  },
  {
    id: "roth",
    title: "Decide about Roth conversions",
    summary: "When they help, and when they don't",
    keywords: "convert ira 401k ladder backdoor tax bracket",
    parts: [
      { title: "What it is", text: "You move money from a 401(k) or IRA to a Roth and pay income tax on it that year. After that it grows free of tax, and you never have to take money out. People who inherit it do, usually within ten years." },
      { title: "When it helps", text: "When you pay a lower rate now than you would later. That is often between the end of work and the start of Social Security and required withdrawals." },
      { title: "When it doesn't", text: "When the rate is the same or lower later, it saves nothing. It can also cost you a health credit before 65, and higher Medicare premiums two years later." },
      { title: "Before you do it", text: "A conversion can't be undone. Converted money has to stay in the Roth for five years or until 59½ to come out without a penalty. Check the amount with a tax adviser." },
    ],
    next: [{ label: "Roth conversions", page: "roth" }, { label: "Taxes", page: "taxes" }],
  },
  {
    id: "claiming",
    title: "When to claim Social Security",
    summary: "What 62, 67 and 70 change",
    keywords: "ssa benefit claim early late delay spouse survivor",
    parts: [
      { title: "The trade", text: `For people born in 1960 or later the full amount starts at 67. At 62 you get ${percent(claimingFactor(62))} of it for life, and at 70 you get ${percent(claimingFactor(70))}. It rises with prices every year either way.` },
      { title: "Waiting is insurance", text: "The larger payment helps most if you live long, which is also when savings run out. If your health is poor or you need the money, earlier can be right." },
      { title: "Two people", text: "When one of two dies, the larger payment goes on and the smaller one stops. So waiting often matters most for the one with the higher pay." },
      { title: "Use your own figure", text: "The app can only guess your benefit from today's pay. Your statement at ssa.gov has the real one." },
    ],
    next: [{ label: "Try another age", page: "what-if" }, { label: "Income", page: "income" }],
  },
  {
    id: "life-events",
    title: "Model life changes",
    summary: "Partner retirement, mortgages, windfalls, medical costs and overseas assets",
    keywords: "partner spouse milestone mortgage windfall inheritance one time medical care overseas foreign currency buy home",
    parts: [
      { title: "Two retirement ages", text: "Under You and timeline, each person can stop at their own age. On a joint plan, keep health cover until both have stopped so the employer cover lasts until the later retirement." },
      { title: "Milestones and one-time events", text: "Add a milestone under Milestones for things like a child leaving home or a mortgage ending, then start or end pay, spending or saving at it. Windfalls, a new roof and a mortgage falling off are one-time items under Income or Spending." },
      { title: "Medical costs climb faster", text: "Health costs often rise faster than other prices. Set a rate above inflation on a health expense, or add a medical or care phase for the ages it starts and ends. Enter the cost in today's dollars." },
      { title: "Overseas assets and future buys", text: "Enter an overseas asset once in US dollars at today's rate, looked up for you or typed in by hand, and the plan keeps those dollars after that. A home or car you plan to buy later goes under Home and debts with its purchase year." },
    ],
    next: [{ label: "Milestones", page: "milestones" }, { label: "Spending", page: "spending" }, { label: "Home and debts", page: "property" }],
  },
  {
    id: "yearly",
    title: "Keep the plan up to date",
    summary: "Ten minutes, once a year",
    keywords: "update new year balances age rules",
    parts: [
      { title: "Move it on a year", text: "Under You and timeline, raise the first year of the plan and your age by one." },
      { title: "Copy in your balances", text: "Take them from your statements, all on the same day. Leave the growth to the app." },
      { title: "Check what changed", text: `Look at pay, spending and saving. The most one person can put into a 401(k) in 2027 is ${formatFullCurrency(limits.plan401k)}, and more from 50.` },
      { title: "Keep a copy", text: "Download the plan as a file before you start. You can load it again under Your plans." },
    ],
    next: [{ label: "You and timeline", page: "you" }, { label: "Accounts", page: "accounts" }],
  },
  {
    id: "spreadsheet",
    title: "Come from a spreadsheet",
    summary: "What to bring over, and what to leave behind",
    keywords: "excel csv import google sheets",
    parts: [
      { title: "Balances", text: "Add one account for each kind of money: 401(k) or IRA, Roth, brokerage and cash. Two accounts of the same kind can be one." },
      { title: "Spending", text: "On the Spending page you can load a file with a name and a yearly amount on each line. Mark what you could live without as nice to have." },
      { title: "Leave out inflation", text: "Enter everything in today's dollars. The app raises prices, brackets and benefits for you, and shows the answers in today's dollars too." },
      { title: "Check the first years", text: "Download every year as a table under Reports and lay it next to your own sheet." },
    ],
    next: [{ label: "Spending", page: "spending" }, { label: "Reports", page: "reports" }],
  },
  {
    id: "family",
    title: "Leave something behind",
    summary: "Names on accounts, tax for heirs and gifts",
    keywords: "estate inheritance will beneficiary death gift trust",
    parts: [
      { title: "Check the names first", text: "Retirement accounts and life insurance go to the person named on their form, whatever a will says. Check them after a marriage, a divorce or a birth." },
      { title: "Not every dollar is worth the same", text: "Heirs pay income tax on a 401(k) or IRA as they take it out. Most have to empty it within ten years, which can push them into a higher bracket. A Roth usually comes free of tax, and a house or brokerage account usually starts again from its value on that day." },
      { title: "Estate tax is rare", text: `In 2027 one person can leave ${formatFullCurrency(estate.exclusion)} without federal estate tax. Some states start much lower, and Washington starts at $3,000,000.` },
      { title: "Gifts", text: `You can give ${formatFullCurrency(estate.yearlyGift)} to each person in 2027 without filing a form.` },
    ],
    next: [{ label: "Estate", page: "estate" }],
  },
  {
    id: "data",
    title: "Where your data lives",
    summary: HAS_ACCOUNTS ? "Your server, your copies, and what is never sent" : "Your device, your copies, and what is never sent",
    keywords: "privacy backup https security server export delete erase shared",
    parts: [
      ...(HAS_ACCOUNTS ? [
        { title: "With an account", text: "Your plans are kept in the database of the server that runs this app. Whoever runs that server can read them. Nothing goes to anyone else." },
      ] : [
        { title: "What we see", text: "Not your numbers. Every calculation runs on your device, and the page tells your browser not to send anything anywhere. There are no accounts, no cookies and no visitor counting. Only your choice of theme stays in your browser. The company that hosts these pages sees ordinary visit details, such as your internet address and the time, as with any website." },
      ]),
      { title: HAS_ACCOUNTS ? "Without one" : "How long a plan lasts", text: "The plan is only in that browser tab and goes away when you close it. An app on a phone's home screen keeps it on the phone for 30 minutes after you leave, and erases it the next time you open the app after that. Download a copy if it matters." },
      { title: "On a computer you share", text: `Some browsers can bring back a closed tab with what was in it. The app then asks before it shows a plan that was left for more than 30 minutes. Erase now, under ${HAS_ACCOUNTS ? "Account and settings" : "Settings"}, removes it for good. Files you downloaded stay until you delete them.` },
      ...(HAS_ACCOUNTS ? [
        { title: "Outside your home network", text: "Over plain http others on the same network could read along. That is fine at home. If you open the app from elsewhere, have your server use https." },
      ] : []),
    ],
    next: [{ label: "Your plans", page: "plans" }, { label: "Reports", page: "reports" }],
  },
];

export const guideOf = (id: string): Guide | undefined => GUIDES.find((guide) => guide.id === id);

/** Every word has to be somewhere in the guide. */
export function searchGuides(query: string): readonly Guide[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return GUIDES.filter((guide) => {
    const text = [guide.title, guide.summary, guide.keywords, ...guide.parts.flatMap((part) => [part.title, part.text])].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
