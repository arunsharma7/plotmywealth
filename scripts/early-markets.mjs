// Works out the yearly market figures for 1900 to 1927 that src/engine/marketHistory.ts holds, and checks the
// method against 1928 to 2025. It only prints: nothing is downloaded or written.
//
//   node scripts/early-markets.mjs data.csv
//
// data.csv is Robert Shiller's monthly data (https://shillerdata.com) as a CSV file, for example the copy at
// https://github.com/datasets/s-and-p-500. Columns used: Date, SP500, Dividend, Consumer Price Index, Long Interest Rate.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const [, , file] = process.argv;
if (!file) {
  console.error("Usage: node scripts/early-markets.mjs data.csv");
  process.exit(1);
}

const [header, ...lines] = readFileSync(file, "utf8").trim().split(/\r?\n/).map((line) => line.split(","));
const column = (name) => {
  const index = header.indexOf(name);
  if (index < 0) throw new Error(`The file has no column "${name}"`);
  return index;
};
const [DATE, PRICE, DIVIDEND, CPI, RATE] = ["Date", "SP500", "Dividend", "Consumer Price Index", "Long Interest Rate"].map(column);
const months = new Map(lines.map((line) => [line[DATE].slice(0, 7), line]));
const read = (year, month, index) => {
  const value = Number(months.get(`${year}-${String(month).padStart(2, "0")}`)?.[index] || NaN);
  if (!Number.isFinite(value)) throw new Error(`No ${header[index]} for ${month}/${year}`);
  return value;
};
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** From December to December, with each month's dividend put back into stocks. */
function stocks(year) {
  let growth = 1;
  for (const month of MONTHS) {
    const [y, m] = month === 1 ? [year - 1, 12] : [year, month - 1];
    growth *= (read(year, month, PRICE) + read(y, m, DIVIDEND) / 12) / read(y, m, PRICE);
  }
  return growth - 1;
}

/** What a bond with ten years to run is worth per dollar when others pay `rate`. */
function bondPrice(coupon, rate) {
  let value = (1 + rate) ** -10;
  for (let year = 1; year <= 10; year++) value += coupon * (1 + rate) ** -year;
  return value;
}

/** Interest at last December's rate, and the change in price when the bond is valued at this December's. */
function bonds(year) {
  const before = read(year - 1, 12, RATE) / 100;
  return before + bondPrice(before, read(year, 12, RATE) / 100) - 1;
}

const prices = (year) => MONTHS.reduce((sum, month) => sum + read(year, month, CPI), 0) / 12;
const inflation = (year) => prices(year) / prices(year - 1) - 1;
const percent = (value) => Number((value * 100).toFixed(2));

const years = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
console.log("Percent a year, 1900 to 1927: stocks, bonds, inflation");
for (const year of years(1900, 1927)) console.log(`  [${percent(stocks(year))}, ${percent(bonds(year))}, ${percent(inflation(year))}], // ${year}`);

registerHooks({ resolve: (name, context, next) => next(name.startsWith(".") && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
const { HISTORICAL_RETURNS } = await import("../src/engine/marketHistory.ts");
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
const swing = (list) => Math.sqrt(mean(list.map((value) => (value - mean(list)) ** 2)));
const link = (a, b) => mean(a.map((value, index) => (value - mean(a)) * (b[index] - mean(b)))) / swing(a) / swing(b);
console.log("\nThe same method against the figures the app already has, 1928 to 2025");
for (const [name, method] of [["stocks", stocks], ["bonds", bonds], ["inflation", inflation]]) {
  const ours = HISTORICAL_RETURNS.map((item) => method(item.year));
  const theirs = HISTORICAL_RETURNS.map((item) => item[name]);
  console.log(`  ${name}: average ${percent(mean(ours))} against ${percent(mean(theirs))}, swing ${percent(swing(ours))} against ${percent(swing(theirs))}, correlation ${link(ours, theirs).toFixed(3)}`);
}
