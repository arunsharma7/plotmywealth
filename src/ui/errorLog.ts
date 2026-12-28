/** The last errors of this visit, for a problem report. They never leave the browser on their own. */
const LIMIT = 10;
const errors: { at: string; text: string }[] = [];

/** Takes out what could say something about a person: addresses, and figures of three digits or more. */
export const withoutPersonal = (text: string): string =>
  text.replace(/[^\s@]+@[^\s@]+/g, "[email]").replace(/https?:\/\/[^\s/)]+/g, "[server]").replace(/["“][^"”]*["”]/g, "[text]").replace(/\d[\d,.]{2,}/g, "[number]");

function note(error: unknown): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}\n${(error.stack ?? "").split("\n").slice(1, 5).join("\n")}` : String(error);
  errors.push({ at: new Date().toISOString(), text: withoutPersonal(text).slice(0, 600) });
  if (errors.length > LIMIT) errors.shift();
}

export function watchErrors(): void {
  window.addEventListener("error", (event) => note(event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => note(event.reason));
}

export const recentErrors = (): readonly { at: string; text: string }[] => errors;
