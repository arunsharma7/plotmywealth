import type { PlanPlace } from "../state/usePlanStore";

/** How long the open plan lasts, in the words of every page that says so. */
export const PLACE_WORDS: Record<PlanPlace, { label: string; text: string }> = {
  account: { label: "Saved", text: "Your plans are saved on the server that runs this app, and nowhere else." },
  tab: { label: "Only in this tab", text: "It's only in this tab, and it goes away when you close it." },
  app: { label: "Only until you leave", text: "It's only on this device, and it's erased 30 minutes after you leave the app." },
  kept: { label: "On this device only", text: "It's only on this device, from before. It stays until you choose what to do with it." },
};
