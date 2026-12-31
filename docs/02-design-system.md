# Design System

Plot My Wealth uses a quiet, paper-like "Notebook" aesthetic with a crisp "Chalk" alternative. Both themes support light and dark appearance. Tokens, primitives, and custom SVG charts live under `src/ui/`.

## Themes and tokens

### Notebook Light

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#F6F1E7` | App background |
| `panel` | `#FFFDF8` | Cards, inspector, rail surfaces |
| `ink` | `#1D1B16` | Primary text and figures |
| `details` | `#676155` | Secondary labels, captions |
| `rule` | `#DED6C5` | 1px hairline dividers |
| `highlight` | `#FFE27A` | Single accent highlight per view |
| `danger` | `#B92E17` | Errors, shortfalls, destructive actions |

### Notebook Dark

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#171511` | App background |
| `panel` | `#221F19` | Cards, inspector, rail surfaces |
| `ink` | `#F3EDE0` | Primary text and figures |
| `details` | `#BDB5A5` | Secondary labels, captions |
| `rule` | `#3A352B` | 1px hairline dividers |
| `highlight` | `#FFE27A` (`onHighlight: #1D1B16`) | Accent highlight; dark text on yellow |
| `danger` | `#FF8A70` | Errors and destructive actions |

### Chalk Light

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#FFFFFF` | App background |
| `panel` | `#F6F6F4` | Surfaces |
| `ink` | `#111214` | Primary text |
| `details` | `#6B6F76` | Secondary text |
| `rule` | `#ECECE9` | Hairlines |
| `highlight` | `#FFE27A` | Accent highlight |
| `danger` | `#B92E17` | Errors and destructive actions |

### Chalk Dark

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#15211C` | App background |
| `panel` | `#1E2D26` | Surfaces |
| `ink` | `#F4F6F2` | Primary text |
| `details` | `#AEBBB3` | Secondary text |
| `rule` | `#33463C` | Hairlines |
| `highlight` | `#FFE27A` (`onHighlight: #111214`) | Accent highlight; dark text on yellow |
| `danger` | `#FF9A82` | Errors and destructive actions |

### Semantic finance series palette

| Semantic role | Light | Dark | Typical series |
| --- | --- | --- | --- |
| Forest | `#1F7A44` | `#6CC48E` | Net worth, surplus, high success rate |
| Cobalt | `#2F5BD3` | `#8FAAFF` | Retirement and taxable accounts |
| Warm Amber | `#B35400` | `#F0A35E` | Real assets, inflation, caution |
| Terracotta | `#C8341C` | `#FF8A70` | Liabilities, shortfalls, taxes |

### Where money comes from

Stacked charts always use these in this order. Both sets were checked for color blindness and for contrast against the page. A legend or label always goes with them.

| Money | Light | Dark |
| --- | --- | --- |
| Pay and other income | `#8C8473` | `#8C8473` |
| Social Security | `#D98A1F` | `#C98500` |
| Cash and brokerage | `#1F7A44` | `#199E70` |
| 401(k) and IRA | `#2F5BD3` | `#3D66D6` |
| Roth | `#8FAAFF` | `#8494F0` |

## Typography

- **Fraunces** (self-hosted Latin variable font): headings, display titles, financial KPIs, and ledger numbers. Financial figures use `font-variant-numeric: tabular-nums`.
- **Instrument Sans** (self-hosted Latin variable font): controls, labels, body copy, navigation, and tables.
- Minimum text size is **12 px**. Fields use 16 px on a phone, because iOS zooms into anything smaller.
- Fonts live in `public/fonts/` (`fraunces-latin-v1.woff2`, `instrument-sans-latin-v1.woff2` with `OFL.txt`). No external Google Fonts requests.

## The page

- **The title is the answer.** It says what the page found, in a sentence, and the yellow highlighter marks the answer. Use `<Mark>` once on a page. It sits behind the whole headline, so it never covers the tails of letters on the line above.
- **Figures explain themselves.** A dotted underline (`<Explained>`) opens how the figure is worked out, with its sources.
- **Notes go in a column on the right** on a computer, and under the page on a phone.
- **Hairline ledgers** (`<Lines>`, `<Facts>`, `<DataTable>`) rather than boxes with shadows.
- **Today's dollars** everywhere. `display.ts` converts results once, at the top of the app.

## Forms

- `<Field>` wraps its control, so the label always belongs to it. `<SettingRow>` does the same for one setting on a line.
- Numbers use `<NumberInput>`: it takes "$9,900" as typed, waits for a pause before it changes the plan, and keeps the value inside its limits.
- Editing happens in the panel on the right. An existing item changes the plan as you type, and the foot of the panel shows what that does to the answer. A new one waits for its button.
- Dates are age-first, with the calendar year shown live beside the age so either way of thinking reads at once.
- Income and spending items offer **Every year** and **Just once**; switching to Just once collapses the item to one year.
- Form controls stay strictly on the Notebook/Chalk theme tokens. Forest green is reserved for chart series and is never a control colour.
- `<RangeInput>` is for trying things out, never for an exact figure.
- Lines of compared versions differ by colour and by dash, three at most, always in the same order. Scores within 3 of 100 are called a tie.

## Frame

| Part | Computer (1024 px and up) | Phone |
| --- | --- | --- |
| Menu | 226 px on the left, in groups | Floating glass bar with Home, Plan, Cash flow, Stress test and More |
| Top | Breadcrumbs, saved state, undo, search, account menu | Plan name or a back link, undo, account |
| Details | Panel on the right (380 px), over the page below 1180 px | Full screen |

Pages fill the window up to 2,300 px. From 1,700 px on, type, charts and the notes column grow with it. Settings and short lists use a `narrow` page instead.

The welcome page is the exception: its words and chart are one block of a fixed size (1,200 px, or 1,360 px in very wide windows) near the top on a computer, so a large window adds margin. It has two buttons side by side, the person's own answer first and the example second. Signing in is the link at the top right (self-hosted edition only). On a phone (`max-width: 680px`), the Welcome page keeps generous balanced proportions on tall/PWA screens (chart grows up to 260 px, full `AdviceNote` + `SourceLink` visible without scrolling), steps down cleanly at `max-height: 760px` so mobile browsers with toolbars still fit with zero scroll, and unlocks scrolling at `max-height: 592px` so tiny screens never overlap.

Quick Start (`StartView`) shows five underlined sentences beside a live `So far` card on desktop (`FanChart` + primary `See the full answer` button). Housing (`rent`, `have a home loan`, `own our home paid off`) uses a shrink-wrapped `<select>` (`@supports (field-sizing: content)`) and opens a quiet Notebook hairline sub-ledger (`.pmw-sub-ledger`) under sentence 3 for loan payment, balance left, home value, and payoff note (fields stay at 16 px on phones). `Break down by account` / `Use two totals instead` sits inside sentence 4 (with 44 px minimum mobile touch height), and the footer links place `See the full answer` in the middle slot alongside planning solo and starting from a plan file.

A page that suggests what to do with money, or tax, sets `advice` on `<Page>`: that puts an asterisk on the title and the note about advice at the end. `AdviceNote` holds the only copy of that text, also for the printed report and the welcome page.

While the scenarios of a plan are worked out, Home shows the path with the same return every year, so the chart is never empty.

On a computer the chart on Home is only as tall as the window leaves room for (`useRoomBelow`), so that the key figures under it show without scrolling. It never gets shorter than 220 px. Windows up to 820 px high also get a smaller title and less space. The rest of the page scrolls.

Nothing scrolls sideways on a phone. Tabs share the width, tables leave out columns marked `wide`, and the opened year has every figure.

### Clock, camera and home bar

The app fills the whole screen when it is opened from a phone's home screen. `src/ui/app.css` keeps the space of the clock, camera and home bar in `--safe-top`, `--safe-right`, `--safe-bottom` and `--safe-left`. Everything that can touch an edge must use them. On iOS 26, an app opened from the home screen gets less height than the screen by the clock's height, as long as its page is shorter than the screen. The `min-height` on `html` in `app.css` prevents that, and so does `apple-mobile-web-app-status-bar-style` with `default`, for icons added since. Never set a height above what the browser gives: the phone cuts off whatever lies outside, and what sits there disappears. iOS reads this setting only when the app is added to the home screen. `public/theme.js` sets the theme before the first paint, because the phone takes the color behind its clock from the first page it draws. The document itself never scrolls, only `.pmw-main` does, so the header can't slide under the clock. To check a change without a phone, set the four variables by hand, for example `59px 0 34px 0` upright and `0 59px 21px 59px` on its side.

### The phone's menu

`.pmw-phone-nav` is a pill of glass that floats `--menu-gap` above the bottom edge, 14 px from the sides and at most 480 px wide. `.pmw-main` reaches the bottom of the screen and scrolls behind it, and ends with enough free space for the last line to clear the bar.

- It is drawn once, in `WorkbenchShell`, outside the pages. One highlight moves by `--at`, the number of the open tab, with `transform` only.
- The tabs are links. `aria-current="page"` gives the open one its solid icon (`<Icon filled>`), its weight and `--menu-accent`.
- No parent may get a `transform`, `filter`, `backdrop-filter`, `mask` or `opacity` below 1. The bar would lose its place or its blur.
- `menuGlass.test.ts` checks the contrast of every theme with black behind the light glass and white behind the dark one. If a colour fails, make the glass less transparent.
- Browsers without blur get a nearly solid bar. People who ask for less transparency or more contrast get a solid one, and with less motion the highlight jumps.

## Charts (`src/ui/charts/`)

Charts are SVG components without a library.

| Component | Use |
| --- | --- |
| `TimeChart` | Every chart over a lifetime: stacked bars, areas, bands and lines on one age axis |
| `FanChart` | The range of scenarios, drawn with `TimeChart` |
| `SwingBars` | What each choice gains or loses, as bars on both sides of zero. A row is a button that picks the choice |
| `LifeTimeline` | An interactive age ruler showing plan spans and turning points (retirement, milestones, events); collapses to a hairline chronological list on narrow phones |

- Under every age axis runs the same line of life events: retirement, Medicare, Social Security and required withdrawals.
- A mouse shows a tooltip. On a touch screen of any size a finger moves a readout above the chart, and up and down still scrolls the page.
- The arrow keys read a chart year by year, and screen readers hear each year's figures.

## Components

Primitives live in `src/ui/components/`. `Page.tsx` holds the building blocks of a page, `Icon.tsx` the line icons. Theme state lives in `ThemeContext.tsx` with `theme` (`notebook` or `chalk`) and `appearance` (`system`, `light` or `dark`).

## Keyboard

- `⌘/Ctrl+K`: search pages and actions
- `⌘/Ctrl+Z` and `⌘/Ctrl+Shift+Z`: undo and redo
- `⌘/Ctrl+S`: save
- `Esc`: close a panel

## Paper

A printed report is always Notebook Light on white, whatever theme the app is in. `PlanReport` sets `data-theme` on itself for that. The first page holds the answer, the chart and four figures, and the tables start on the second page. On a phone the preview shows the first page only.
