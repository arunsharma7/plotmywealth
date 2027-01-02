# Architecture

Plot My Wealth is a client-side React application built in **two editions from one codebase**: a **self-hosted container** with PocketBase for optional accounts and saved plans, and a **static public site** (`npm run build:public`, see [Public site](04-public-site.md)) that omits PocketBase and blocks network calls via CSP (`connect-src 'none'`). `HAS_ACCOUNTS` in `src/edition.ts` gates anything requiring accounts, a server, or the internet. This document describes the module boundaries, the pure simulation engine, the Web Worker execution path, and the persistence layer.

## High-level shape

```text
┌──────────────────────────── Browser ────────────────────────────┐
│  React UI (src/App.tsx + src/features/* + src/ui/*)             │
│       │                     │                    │              │
│       ▼                     ▼                    ▼              │
│  runProjection()     useSimulationWorker()   usePlanStore()     │
│  (main thread,       (main thread hook)      (src/storage/*,    │
│   deterministic)            │                 Web Storage)      │
│                             ▼                                   │
│                    sim.worker.ts (Web Worker)                   │
│                    ├── runRealMarketSimulation()                │
│                    └── runHistoricalSimulation()                │
└─────────────────────────────┬───────────────────────────────────┘
                              │ /api/... (same-origin)
                              ▼
            PocketBase v0.39.x (one process, one port)
            /        web app        /_/  admin dashboard
            /api/    auth + plans collection (RLS per user)
                              │
                              ▼
                     /data (SQLite, backups)
```

## Engine modules (`src/engine/`)

The engine is pure, synchronous TypeScript with no DOM or React dependencies. It never mutates the `PlanData` passed to it.

| Module | Responsibility |
| --- | --- |
| `rules/` | One file for each tax year with every figure, its official source and the day it was read. `rulesFor(year)` picks the newest that apply, and `ruleGrowth()` raises them with the plan's inflation for later years |
| `tax.ts` | `taxBill()`: federal income tax after the standard deduction, tax on gains, payroll tax and one flat state rate. `taxableSocialSecurity()` from IRS Publication 915 |
| `rmd.ts` | IRS Uniform Lifetime Table (ages 72 to 120), `rmdStartAge(birthYear)` (73, or 75 if born in 1960 or later) and `calcRMD(priorYearEndBalance, age, birthYear)` |
| `projection.ts` | The yearly engine: `simulatePlan(plan, marketFor)` runs a plan with any sequence of returns, and `runProjection(plan)` runs it with the expected ones |
| `prepare.ts` | `preparePlan()` turns dates that follow an event (`retirement`, `partnerRetirement` from `partnerRetirementAge`, or `medicare`) or a named milestone (`settings.milestones`, in the owner's age) into years on income, spending and saving rules (`startMilestoneId` / `endMilestoneId`), and adds the account for leftover money. A milestone id that no longer resolves falls back to the item's plain years |
| `homeSale.ts` | `saleOf()` and `loansOn()`: price after costs, taxable gain after the home exclusion, and the loans that end with a sale |
| `loanPayoff.ts` | `estimateLoanPayoff()` walks a loan month by month with the same steps as `payLoans`, including a payoff year or an earlier sale of a linked asset (`linkedSellYear()`), and `loanPayoffSummary()` gives the one-line age-and-year note shown in list rows |
| `socialSecurity.ts` | `estimateSocialSecurity()`: a rough benefit from today's pay, by the formula of the year |
| `firstPlan.ts` | `planFromAnswers()`: a whole plan from the five sentences a newcomer fills in. Savings start as two boxes, 401(k)/IRA and cash/brokerage, with an optional four-bucket breakdown (adding Roth and separating brokerage from cash). Housing covers `rent`, `mortgage` (with linked home & payoff summary), or `owned` (paid off) |
| `health.ts` | The tax credit for health cover before 65, Medicare premiums by income, and who needs cover in a year. `healthCoverStartAge()` is where employer cover ends; with `health.coverUntilBothRetire` on a joint plan it is the later of the two retirements, and the engine prices the premium at that age |
| `afterTax.ts` | The tax still owed on savings after the last year, the one measure that every tax move is judged by |
| `advice.ts` | Tries Roth conversions, early gains and withdrawal mixes, and says what each leaves after tax |
| `life.ts` | `planAt(plan, age)`: the plan as it applies at one age, after a move abroad or the death of a partner |
| `estate.ts` | `estateOf(plan, year)`: what is left, what heirs pay on it, federal estate tax and Washington's |
| `versions.ts` | `applyChanges(plan, changes)`: the plan with a version's changes made. `describeChanges()` and `adoptVersion()` |
| `sensitivity.ts` | `factorsOf(plan)`: the inputs that What matters most moves one at a time, a little each way |
| `trustFund.ts` | `payableShare(year)`: what Social Security could pay without a change in law, from the 2026 Trustees Report |
| `percentiles.ts` | `summarizeRuns(runs)` turns many runs into yearly bands of savings, the success rate and the outcome of each run |
| `random.ts` | A small seeded random source, so the same plan always gives the same answer |
| `marketHistory.ts` | Yearly stock returns, bond returns and consumer prices, with their sources: `HISTORICAL_RETURNS` from 1928 and `MARKET_YEARS` from 1900 to 2025 |
| `realMarkets.ts` | `startRealMarkets(plan)`: futures made of stretches of real years, some at a time. `runRealMarketSimulation(plan, numRuns?)` does it in one go |
| `future.ts` | `futureOf(plan, future)`: one of those futures from the inside, with its real years and the plan's way through them |
| `openings.ts` | The four ways retirement can begin, with their cut-offs |
| `historical.ts` | `runHistoricalSimulation(plan)`: the plan replayed from every past year with enough history after it |
| `levers.ts` | Changes that Home tries out, such as working longer or claiming Social Security later |
| `display.ts` | Turns results into today's dollars. The engine itself works in the dollars of each year |
| `defaults.ts` | `getDefaultPlan()` sample plan |
| `example.ts` | The sample plan's 5,000 futures, worked out ahead of time (`exampleYears.json`), so that the welcome page and the example on Home show their chart at once. A test compares the file with the engine. After a change to the engine, the rules or the sample plan, write it again with `npx vitest run src/engine/__tests__/example.test.ts -u`. It holds first years up to 2030; add later ones in that test |
| `index.ts` | Barrel re-export of all engine modules |
| `sim.worker.ts` | Web Worker entry; receives `{ id, kind, plans, runs }` and posts `{ id, results }` or an error |
| `useSimulationWorker.ts` | `useSimulation(plan)` and `useSimulations(plans)`; a newer request ends the previous worker |

### What happens in each year

All three modes use the same yearly steps and differ only in market returns. One snapshot covers each age from `settings.currentAge` to `settings.maxAge`:

1. **Sales:** a real asset whose `sellYear` it is turns into money, after selling costs, the loans on it and tax on the gain. A home gain is free of tax up to $250,000, or $500,000 on a joint return.
2. **Income:** active sources, with their growth rate, and with inflation when entered in today's dollars. Social Security comes from income sources of that type. Without one, the amount in Settings starts at the chosen age and rises with inflation.
3. **Loan payments:** twelve monthly payments with interest. Anything still owed in the payoff year is paid that year.
4. **Required distributions:** prior year-end balance divided by the IRS factor, for tax-deferred accounts with `rmdType === "own"`. The money pays for spending first.
5. **Savings (while working):** savings rules in priority order, cut back when income doesn't cover them. They end when the owner retires. A rule for a partner's account, or one that ends when the partner retires, runs until both have. A 401(k) gets the employer match.
6. **Health coverage:** with a premium in Settings, each person from retirement until 65 pays it, less the credit for that year's income. With `health.medicare`, each person from 65 pays Part B, and more when income two years earlier was high.
7. **Taxes:** federal income tax on pay, distributions, tax-deferred withdrawals and the taxable part of Social Security, less tax-deferred savings and the standard deduction. Gains and dividends of brokerage accounts are taxed at 0%, 15% or 20% on top of that. Pay also carries payroll tax. The state rate from Assumptions applies to taxable income without Social Security. Withdrawals from a tax-deferred account before age 59½ add the 10% penalty.
8. **Roth conversion:** the yearly amount moves from tax-deferred accounts to the first Roth, or to one that `preparePlan()` adds, and counts as income.
9. **Withdrawals:** when money is short, leftover cash goes first, then accounts. The amount includes the tax that the withdrawal causes, and any health credit that it takes away. Selling from a brokerage account takes out cost and gain in the same proportion.
10. **Shortfall:** bills that nothing can cover. It is reported and not carried forward as debt.
11. **Leftover money:** goes where `settings.surplus` says. Cash (`unallocatedCash`) earns nothing. With `brokerage` it joins the first brokerage account, or one that `preparePlan()` adds.
12. **Early gains:** with `harvest`, the year is run again with as many gains sold and bought back as still fit in the 0% rate, without losing the health credit.
13. **Growth:** `stockAllocation * stocks + bondAllocation * bonds - feeRate`. Cash accounts don't grow. Real assets grow until they are sold.

Every dollar is accounted for, and `cashflow.test.ts` checks it for each year:

```text
income + sales + withdrawals + shortfall = expenses + loan payments + taxes + contributions + leftover money
```

### Modelling choices

| Choice | Rule |
| --- | --- |
| Withdrawal order | The plan's own withdrawal rules, then cash, taxable, tax-deferred, tax-free. `drawOrder` can put tax-deferred before taxable. Or all accounts in proportion. |
| Withdrawal mix | `drawMix` takes a yearly amount from tax-deferred accounts before the rest, in the usual order only. Required distributions count towards it. |
| Following savings | `spendShare` sets retirement spending to a share of savings. Only spending that isn't essential moves, from nothing to 1.5 times the plan. |
| Judging a move | `advice.ts` counts leftover money as invested before and after the move, also when the plan keeps it in cash. Then `afterTax.ts` takes off the tax still owed at the end, the same way on both sides: what is left in tax-deferred accounts as income and the growth in brokerage accounts as gains, in equal parts over ten years, on top of the last year's other income. A Roth is free. Someone who inherits a brokerage account usually owes nothing on its growth, and the pages say so. A move is only suggested when it isn't a loss for them either. |
| Roth before 59½ | What was paid in comes out free, and conversions do after five years. Converted money taken sooner costs the penalty and no tax again. All of it goes before a tax-deferred account with a penalty. Growth goes last, with tax and the penalty. |
| Health credit | A withdrawal is kept under the income limit for the credit when that can pay the bills. |
| When a plan fails | The first year with a shortfall, even if later years recover. With `failWhen: "mustHaves"`, spending that isn't essential is dropped first. |
| House | Sold only in its `sellYear`, or with `sellHouseIfNeeded` in the first year that would fall short. |
| Spending that can shrink | `canShrink` cuts an expense by 20% in a retirement year that starts with savings more than 20% below the plan with average returns. |
| Spending | Expenses and loan payments. `retirementSpending` only sets the Milestones targets. |
| Social Security | Entered as the benefit at the chosen start age, so it is not adjusted again for claiming early or late. |
| Leftover income | Saved, not spent. New plans invest it, and plans from before that choice keep it in cash. |

### Tax rules by year

The newest rules in the app are for 2027. Each figure in `src/engine/rules/2027.ts` was read on the official page named next to it, and the Assumptions page shows the same list. Later years use the same brackets, raised with the plan's inflation. Amounts that the law fixes in dollars stay fixed: the Social Security thresholds, the net investment income tax and the additional Medicare tax. To add a year, add a file and list it in `rules/index.ts`. Don't edit a released one.

### Known simplifications

- State tax is one flat rate that the user enters.
- Only the standard deduction is used. Without `partnerAge`, both people on a joint return count as the same age.
- Contribution limits are not enforced. Home points out a 401(k) rule that goes over the limit.
- `premium` is the price at the age work ends. After that it follows the federal age curve, which a few states don't use.
- The extra deduction from 65 ends after 2028, as the law says now. Its amounts don't rise with inflation.
- Growth in a Roth is free of tax from 59½, without checking that the account is five years old. Leaving a job at 55 or later doesn't open its 401(k) early.
- Cover offered by a partner's job, and income of children who file, don't change the credit.
- Medicaid isn't modelled, also not for states where it goes above the poverty line. With income under the poverty line the plan counts the full price. The poverty line is the one for the 48 states and DC.
- The first two years of Medicare use the base premium when there is no income on record. Drug plan premiums aren't counted, only the extra for a high income. The highest income tier rises with inflation like the others.
- Selling the house doesn't add rent. The home exclusion assumes two years of living there.

### Overseas assets and things bought later

A real asset's money fields are always US dollars. `sourceCurrency`, `sourceAmount`, `conversionRate` and `convertedOn` on an overseas asset are display and audit notes only; the engine never reads them, and no ongoing exchange-rate drift is modelled — the dollars grow at the asset's own growth rate.

An asset with `purchaseYear` after `settings.currentYear` starts at $0 and counts for nothing in `ownedValue()` until that year. In the purchase year its cost — `purchasePrice`, or `currentValue` when no price is set, in today's dollars grown with inflation — is spent before tax (`beforeTax` in `runYear`), becomes its value and its cost basis, and grows at the end of that year like any other asset. A later sale is taxed on the gain over that inflated cost (`assetBasis` in the simulation state, passed to `saleOf()`). A sale year equal to the purchase year sells it at that cost, after buying. `sellHouseIfNeeded` only sells houses owned at a year's start, so a future home is never sold before — or in the year — it is bought. `YearlySnapshot.assetPurchases` carries the year's spending (scaled by `snapshotsToday()`, shown by `moneyOf()` and the spreadsheet download). Buying and selling in one year is the only way the new field changes a year; plans without future purchases are unchanged.

Looking up today's rate (`src/lib/fxRates.ts`) sends only the currency code — `from=USD&to=CODE` — to the public Frankfurter API (European Central Bank reference rates), with a 6-second timeout and a session cache of successful answers only. No amount, account or other plan data leaves the browser, and the conversion happens once, at the moment of lookup; entering the rate by hand works offline. In the self-hosted container (`HAS_ACCOUNTS`) that lookup is available; in the public build (`connect-src 'none'`), network lookups are omitted and rates are entered manually.

### Life abroad and living alone

`settings.abroad` and `settings.alone` change every year from an age on. `planAt()` turns them into a plain plan for that year, so the rest of the engine doesn't know about them.

- **Abroad:** all spending is multiplied by `livingCost` and by the drift of the dollar. State tax and the credit for health coverage end, but coverage still costs something: `healthCost` before 65, or the full US price until someone fills it in, and `healthFrom65` after that. The page names what ends and says so when coverage has no cost. `extraTax` is one rate on all income, on top of US tax. There are no tax tables, treaties or credits of other countries.
- **Alone:** single brackets, the larger of the Social Security payments, none of the partner's other income, and `spendingShare` of the spending. One Social Security amount for two people becomes two thirds of it. The year of the death already counts as single. Pages that show a limit, such as the room at the 0% rate or the end of the health credit, take it from `planAt()` for that year, because the limits of a couple no longer hold.

### Estate

Heirs pay `estate.heirTaxRate` on what is left in tax-deferred accounts. The federal limit counts twice for a couple, which assumes that the family files for it after the first death. After that death the part passed on stays at the limit of that year. State estate tax comes off before the federal one. Heirs take the federal estate tax on a 401(k) or IRA off their income. Property overseas counts for the federal tax and not for Washington's. The page and the report also show the tax from `afterTax.ts`, for someone who spends the savings themselves. Washington is the only state with its own table, and its amounts don't rise with inflation. Until someone picks a state, the page says next to the total that state estate tax isn't counted. `goesTo` on an account or a thing is a note in the person's own words, and nothing is worked out from it. `EstateView` also shows the split between what heirs keep and taxes, plots net worth against after-tax value to heirs across `snapshots` with `TimeChart`, and links to Roth conversions when they leave heirs more.

### Versions

A version is `{ id, name, changes }` in `plan.versions`. It stores only what differs, so it follows every edit of the plan. `applyChanges` builds the full plan from it each time, and the engine itself knows nothing about versions. What if, Home's suggestions and Compare all use the same changes. To add one: a field in `PlanChanges`, a step in `applyChanges`, words in `describeChanges` and a control in `whatif/controls.tsx`.

Money left over that stays in cash barely moves how often a plan lasts, but it can turn around which of two plans ends with more. What if and Compare say so when `leavesCashIdle()` is true.

Two settings test bad luck and work in every mode. `badStart` replaces the first ten years of retirement with 1965 to 1974. `lowerSocialSecurity` pays what the trustees expect after 2034.

### Simulation outputs

`runProjection` returns `YearlySnapshot[]`. The simulations of real markets and of history return a `SimulationResult`: `years` with `p10`, `p25`, `p50`, `p75`, `p90` and `successRate`, and `runs` with the age at which each run failed and what it had left. The bands show savings, which are all accounts and cash without a house. `successRate` is the percentage of runs that have paid every bill from the start through that year, so it never rises over time.

### Real market model

`realMarkets.ts` builds a future from the real years in `MARKET_YEARS`. The random source is seeded and every plan gets the same futures, so a change in the result comes from the plan and not from luck.

1. **Stretches:** it starts at a random year since 1900 and goes on year by year, with a 1 in 10 chance each year of jumping to another random year. So stocks, bonds and inflation of a year stay together, and so do crashes and recoveries.
2. **Level:** each year's own inflation is taken out and the plan's is put in. Then stocks and bonds are moved so that they compound at the plan's own averages. History gives the ups and downs, never the average.
3. **Openings:** `openings.ts` sorts each future by its first ten years of retirement: high inflation, crash or slump, long bull, or ordinary. The first rule that fits wins. It looks at what really happened, with a fixed mix, so the shares don't depend on what the plan holds. The four groups add up to the headline.

The words for it are in `src/features/markets.ts`. The pages call a future a scenario.

The plan itself meets 5,000 futures (`FULL_RUNS`). The worker sends an answer after the first 1,000 and a fuller one at the end. Other versions of the plan, such as levers and mixes, meet only the first 1,000, and `inStepWith()` moves their score by what the other 4,000 changed for the plan. So a version without changes always shows the plan's own score.

### Historical model

`marketHistory.ts` stores yearly total returns of the S&P 500 and of a 10-year US Treasury bond, and consumer prices, from 1928 to 2025. A trial starts in each year that has enough history after it, without wrapping around. Each year's return is taken after that year's real inflation and put on top of the plan's own inflation, so all amounts stay comparable.

The years from 1900 to 1927 come from Robert Shiller's monthly data. `scripts/early-markets.mjs` works them out: stocks with dividends from December to December, and bonds from the long interest rate, as last year's interest plus the change in price of a 10-year bond. The script also runs the same method on 1928 to 2025 and prints how close it comes. Two limits: his prices are monthly averages, which smooths sharp moves, and consumer prices before 1913 come from an older index that jumps around more.

## Worker and cancellation

Simulations run in a Web Worker, so the page stays free while someone types:

1. The hook waits for a short pause in typing, then posts `{ id, kind, plans, full }` to `sim.worker.ts`.
2. A newer edit ends the previous worker, so old work never competes with the latest plan.
3. The last results stay on the page, dimmed, until the new ones arrive.
4. Several plans are shared out over up to four workers, and all meet the same futures.
5. Errors come back in the hook's `error` field.

The worker imports the same pure engine modules as the tests.

## Pages

`src/features/pages.ts` lists every page with its title, icon and parent. The side menu, the phone's bottom bar, breadcrumbs and search all come from it. The address keeps the page after a `#` (`src/ui/router.ts`), so back, reload and bookmarks work on any host without server rules.

Guides are plain data in `features/help/guides.ts`, and take their figures from the rules. Each has its own address, such as `#/help/roth`. The search window finds guides, pages and everything in the plan.

A report is the `PlanReport` component, printed by the browser. The `@media print` rules in `app.css` hide everything around it, so there is no PDF library. The problem report under Help holds the build, the browser, which settings are in use and the last errors. `errorLog.ts` takes emails, addresses, quoted text and figures out of those, and nothing is sent anywhere.

## Persistence and storage adapter (`src/storage/` & `src/state/`)

- `src/lib/pb.ts` owns the low-level PocketBase client. `VITE_POCKETBASE_URL` is optional; when empty, the client uses the current origin and PocketBase serves `/api` on the same origin as the app.
- Authenticated users read/write their own rows in the `plans` collection. Row-level security uses `user = @request.auth.id` on list, view, create, update, and delete.
- `src/storage/adapter.ts` defines the `StorageAdapter` contract (`listPlans`, `savePlan`, `deletePlan`, auth helpers).
- `src/storage/pocketbase.ts` wraps `src/lib/pb.ts` for cloud auth/CRUD and abort/error handling.
- `src/storage/visit.ts` keeps the plan of someone without an account for as long as the visit lasts, and `src/storage/kept.ts` holds plans that wait for a decision. See [Plans without an account](#plans-without-an-account).
- `src/storage/local.ts` reads and writes plan files: versioned `.json` export and import with schema validation.
- `src/state/planHistory.ts` provides pure immutable undo/redo state transitions (unit-tested in `src/state/__tests__/planHistory.test.ts`).
- A signed-in edit is saved about a second after the last change. Switching, copying or adding a plan saves it first and stays put when that fails. When the page is hidden or closed, the save is sent with `keepalive`, and `src/state/unsaved.ts` holds the change in the tab until the server has it, so a reload finds it. A server that is down is asked again, up to every 30 seconds.
- `logout()` in the store returns false when a change isn't on the server yet: the server is down, auto-save is off, or a held change waits after a reload. `SignOutDialog` then offers to save it, download it, stay, or leave without it.
- `src/state/usePlanStore.ts` centralizes active plan state, sync status (`saved`, `unsaved`, `syncing`, `offline`), the plan of a visit, debounced cloud auto-save toggle, and undo/redo history.

### Plans from earlier versions

`plans` has one column for each part of a plan, so a new part needs a new file in `pb_migrations/` and a line in `src/lib/pb.ts` and `src/storage/pocketbase.ts`. New settings need neither.

Every field added to a plan is optional, and leaving it out means what the app did before. So an old plan needs no conversion, gives the same answer and is stored back as it was. `savedPlans.test.ts` checks this with a plan in the first format. Keep it that way: never give a missing field a new meaning, and never edit that file.

### Who sees what first

`usePlanStore` has a `stage`: `none` (no plan yet: welcome and the five sentences), `loading`, `unreachable`, `ready` and `away`. Plans of signed-in people aren't kept in the browser: they come from the server each time.

### Plans without an account

Such a plan ends with the visit. `place` in the store says which of these holds, and `placeWords.ts` has the words for it.

| Where | Kept in | Ends |
| --- | --- | --- |
| A browser tab | `sessionStorage` | When the tab closes. A reload keeps it |
| An app on a home screen | `localStorage`, with the time it was last in use | 30 minutes after someone leaves. The next opening erases it |

- **Tabs that come back:** browsers can restore a closed tab with its storage. After 30 minutes without use the stage is `away`, and the app asks whether to carry on or erase before it shows anything of the plan.
- **Home screen apps:** a phone may end one at any moment while another app is open, which is why they get the 30 minutes. The five sentences are kept half filled in for the same reason.
- **Erase now** clears the storage and loads the page again, so nothing is left in memory either.

`kept.ts` is the exception, for plans that must not vanish: the one that earlier versions saved in `localStorage` (`plotmywealth_plan`), and a change that was under way when a sign-in ran out. They stay on the device until the person adds them to an account or erases them. `WaitingPlanView` asks. An empty account takes them, and the plan of the visit, without asking. A plan leaves the device only after the server has it. The first versions stored their example there too, and `isFirstExample()` treats an unchanged one as no plan.

`earlierNames.ts` runs before anything else reads the storage. The app had another name before, and this moves what a browser stored under it to the names used now.

`pb_hooks/server.pb.js` answers `/api/plotmywealth/server` with whether email is set up, so the reset page never promises a mail that can't come.

## Configuration boundaries

- Browser code only reads `VITE_POCKETBASE_URL` (public, non-secret).
- `docker/entrypoint.sh` reads `PUID` and `PGID` at container start; `pb_hooks/admin.pb.js` reads `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD`.

## Container

- `Dockerfile` builds the web app, downloads a checksum-verified PocketBase and copies both into one Alpine image for `amd64` and `arm64`.
- `docker/entrypoint.sh` checks that `/data` is mapped and writable, drops root to `PUID:PGID` and starts PocketBase with `--publicDir` pointing at the web app.
- `pb_migrations/` is applied on every start, so an empty volume gets the `plans` collection and its access rules without manual setup. Dashboard changes to collections are stored in the database only (`--automigrate=false`).
- `pb_hooks/cache.pb.js` sets browser cache headers.
- `scripts/smoke-test.sh` runs in GitHub Actions against every built image before it is published.
