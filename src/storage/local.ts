import type { PlanData } from "../types";

/** Where earlier versions of the app kept the plan of someone without an account. */
export const LOCAL_STORAGE_KEY = "plotmywealth_plan";
export const EXPORT_SCHEMA_VERSION = 1;

export interface ExportedPlanFile {
  schemaVersion: typeof EXPORT_SCHEMA_VERSION;
  app: "Plot My Wealth";
  exportedAt: string;
  plan: PlanData;
}

export type ParsePlanResult =
  | { ok: true; plan: PlanData }
  | { ok: false; error: string };

const REQUIRED_PLAN_ARRAYS = [
  "accounts",
  "income",
  "expenses",
  "liabilities",
  "realAssets",
  "cashFlowPriorities",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validatePlanData(candidate: unknown): ParsePlanResult {
  if (!isRecord(candidate)) {
    return { ok: false, error: "Plan file must contain a JSON object." };
  }

  const settings = candidate.settings;
  if (!isRecord(settings)) {
    return { ok: false, error: "Missing or invalid plan settings object." };
  }

  if (typeof settings.name !== "string" || settings.name.trim().length === 0) {
    return { ok: false, error: "Plan settings must include a non-empty name." };
  }

  const numericFields = [
    "currentYear",
    "currentAge",
    "maxAge",
    "inflationRate",
    "stockAllocation",
    "bondAllocation",
  ] as const;

  for (const field of numericFields) {
    if (!isFiniteNumber(settings[field])) {
      return { ok: false, error: `Plan setting "${field}" must be a finite number.` };
    }
  }

  if (settings.filingStatus !== "single" && settings.filingStatus !== "marriedFilingJointly") {
    return { ok: false, error: 'Plan setting "filingStatus" must be "single" or "marriedFilingJointly".' };
  }

  for (const key of REQUIRED_PLAN_ARRAYS) {
    if (!Array.isArray(candidate[key])) {
      return { ok: false, error: `Plan field "${key}" must be an array.` };
    }
  }

  return { ok: true, plan: candidate as unknown as PlanData };
}

export function serializePlanExport(plan: PlanData): string {
  const payload: ExportedPlanFile = {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    app: "Plot My Wealth",
    exportedAt: new Date().toISOString(),
    plan,
  };
  return JSON.stringify(payload, null, 2);
}

export function parsePlanImport(raw: string): ParsePlanResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Invalid JSON file." };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: "Plan file must contain a JSON object." };
  }

  // Handle versioned Plot My Wealth export envelope
  if ("schemaVersion" in parsed) {
    if (parsed.schemaVersion !== EXPORT_SCHEMA_VERSION) {
      return {
        ok: false,
        error: `Unsupported schema version: ${String(parsed.schemaVersion)}. Expected version ${EXPORT_SCHEMA_VERSION}.`,
      };
    }
    if (!("plan" in parsed)) {
      return { ok: false, error: 'Versioned plan file is missing the "plan" property.' };
    }
    return validatePlanData(parsed.plan);
  }

  // Also accept raw PlanData objects directly
  return validatePlanData(parsed);
}

/** Compares content and not the order of fields, which a server may change. */
export function samePlan(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return a === b;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => samePlan(left[key], right[key]));
}

export function sanitizeFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "plan";
}

export function downloadPlanJson(plan: PlanData): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const json = serializePlanExport(plan);
  downloadText(json, `${sanitizeFileName(plan.settings.name)}.plotmywealth.json`, "application/json");
}

export function downloadText(text: string, fileName: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
