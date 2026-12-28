import { v4 as uuidv4 } from "uuid";
import type { Expense } from "../../types";

/** Splits one line of a CSV file. Quotes may hold commas, and a doubled quote stands for one. */
function cells(line: string, separator: string): string[] {
  const found: string[] = [];
  let text = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { text += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === separator && !quoted) { found.push(text.trim()); text = ""; }
    else text += char;
  }
  return [...found, text.trim()];
}

const COLUMNS: Record<"name" | "amount" | "from" | "to" | "flexible", RegExp> = {
  name: /^(name|item|spending|expense|description)$/i,
  amount: /^(amount|a year|per year|yearly|annual|cost).*$|^.*amount.*$/i,
  from: /^(from|start|first).*$/i,
  to: /^(to|end|last|until).*$/i,
  flexible: /^(nice to have|flexible|optional).*$/i,
};

export function readSpending(text: string, currentYear: number): { items: Expense[]; problem?: string } {
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  const separator = rows[0]?.includes(";") && !rows[0].includes(",") ? ";" : ",";
  const head = cells(rows[0] ?? "", separator);
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, test]) => [key, head.findIndex((name) => test.test(name))])) as Record<keyof typeof COLUMNS, number>;
  if (at.name < 0 || at.amount < 0) return { items: [], problem: "The file needs a first row with the columns name and amount" };

  const items: Expense[] = [];
  for (const [index, row] of rows.slice(1).entries()) {
    const line = cells(row, separator);
    const amount = Number((line[at.amount] ?? "").replace(/[$,\s]/g, ""));
    if (!line[at.name] || line[at.amount] === "" || !Number.isFinite(amount) || amount < 0) {
      return { items: [], problem: `Row ${index + 2} has no name or no usable amount, so nothing was added` };
    }
    const year = (column: number) => Number(line[column]) || undefined;
    items.push({
      id: uuidv4(), name: line[at.name], category: "other", amount, currencyMode: "todaysCurrency", changeMode: "none",
      startYear: year(at.from) ?? currentYear, endYear: year(at.to), isEssential: !/^(y|yes|true|1|x)$/i.test(line[at.flexible] ?? ""),
    });
  }
  return items.length > 0 ? { items } : { items, problem: "The file has no rows under its first one" };
}
