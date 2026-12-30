import { useCallback, useEffect, useRef, useState } from "react";
import { HAS_ACCOUNTS } from "../edition";
import { getDefaultPlan } from "../engine/defaults";
import type { FirstAnswers } from "../engine/firstPlan";
import {
  type AuthUser,
  type StoredPlan,
  type KeptPlan,
  clearVisit,
  downloadPlanJson,
  dropKept,
  endVisit,
  findVisit,
  getErrorMessage,
  isAbortError,
  isUnauthorizedError,
  hasVisitExpired,
  isHomeScreenApp,
  keepPlan,
  listKept,
  samePlan,
  parsePlanImport,
  pocketbaseAdapter,
  saveVisit,
  touchVisit,
  updateKept,
} from "../storage";
import type { PlanData } from "../types";
import {
  type PlanHistoryState,
  type SyncStatus,
  canRedo as canRedoHistory,
  canUndo as canUndoHistory,
  createPlanHistory,
  pushPlanState,
  redoPlanState,
  replacePlanState,
  undoPlanState,
} from "./planHistory";
import { dropUnsaved, holdUnsaved, peekUnsaved, takeUnsaved } from "./unsaved";

export type NotifyKind = "success" | "error" | "warning";

export interface UsePlanStoreOptions {
  onNotify?: (message: string, kind: NotifyKind) => void;
}

const AUTOSAVE_KEY = "plotmywealth_autosave";
const LOCAL_SAVE_DEBOUNCE_MS = 250;
const CLOUD_AUTOSAVE_DEBOUNCE_MS = 1000;
/** A server that is down is asked again after 1, 2, 4 seconds and so on, up to this. */
const MAX_RETRY_MS = 30_000;

function readInitialAutoSave(): boolean {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw === "false") return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

/** Whether the plan on screen is the person's own. */
export type PlanStage =
  /** Signed in, and the saved plans are on their way. */
  | "loading"
  /** Signed in, and the server didn't answer. */
  | "unreachable"
  /** Nobody has made a plan here yet. */
  | "none"
  /** The browser brought back a tab that was closed a while ago. Whoever is here now is asked first. */
  | "away"
  | "ready";

/** Where the open plan is kept, which is how long it lasts. */
export type PlanPlace =
  | "account"
  /** Until the tab closes. */
  | "tab"
  /** In an app on a home screen: until half an hour after someone leaves it. */
  | "app"
  /** On this device until the person decides about it. */
  | "kept";

export interface WaitingPlan extends KeptPlan {
  /** From this visit, so it goes when the visit ends. The others stay on the device. */
  endsWithVisit?: boolean;
}

export interface PlanStore {
  plan: PlanData;
  stage: PlanStage;
  place: PlanPlace;
  /** When the tab that came back was last used. */
  awaySince: number | null;
  carryOn: () => void;
  /** Erases the plan of someone without an account, here and in memory. */
  eraseOpenPlan: () => void;
  /** The five sentences, as someone without an account left them. */
  answers: FirstAnswers | null;
  saveAnswers: (answers: FirstAnswers) => void;
  /** Plans on this device that aren't in the account, or that wait for a decision. */
  waiting: WaitingPlan[];
  /** Whether to ask about them now. */
  askWaiting: boolean;
  postponeWaiting: () => void;
  askAgain: () => void;
  /** Works on it where it is, without an account. */
  openWaiting: (id: string) => void;
  addWaiting: (id: string) => Promise<void>;
  /** The next sign-in puts it in the account. */
  addWaitingAfterSignIn: (id: string | null) => void;
  eraseWaiting: (id: string) => void;
  /** Makes this the open plan, as a new one for someone who is signed in. */
  startPlan: (plan: PlanData) => Promise<boolean>;
  reload: () => Promise<void>;
  canUndo: boolean;
  canRedo: boolean;
  currentUser: AuthUser | null;
  savedPlans: StoredPlan[];
  activePlanId: string | null;
  syncStatus: SyncStatus;
  autoSave: boolean;
  setAutoSave: (enabled: boolean) => void;
  updatePlan: (nextOrUpdater: PlanData | ((current: PlanData) => PlanData)) => void;
  undo: () => void;
  redo: () => void;
  savePlan: (overrideName?: string) => Promise<void>;
  saveAsNew: (name: string) => Promise<void>;
  renamePlan: (newName: string) => Promise<void>;
  deleteActivePlan: () => Promise<void>;
  /** False when the open plan has a change that could not be saved, so that it isn't lost. */
  selectPlan: (id: string) => Promise<boolean>;
  exportPlanJson: () => void;
  importPlanJson: (raw: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, passwordConfirm: string) => Promise<void>;
  /**
   * Signs out, unless a change would be lost with it. False then, and the person decides: "save" tries
   * once more, and "leave" signs out without the change.
   */
  logout: (how?: "check" | "save" | "leave") => Promise<boolean>;
  /** Downloads the change that isn't on the server. */
  downloadUnsaved: () => void;
}

/** Said when someone without an account asks to save. */
const PLACE_NOTES = {
  kept: `It's on this device. ${HAS_ACCOUNTS ? "Sign in to put it in your account" : "Download it to keep a copy"}`,
  app: `It's erased 30 minutes after you leave. ${HAS_ACCOUNTS ? "Sign in or download" : "Download"} it to keep it`,
  tab: `It goes away when you close this tab. ${HAS_ACCOUNTS ? "Sign in or download" : "Download"} it to keep it`,
} as const;

const VISIT_ID = "visit";

/** The plan of this tab counts as waiting once someone is signed in. */
function readWaiting(signedIn: boolean, openId: string | null = null): WaitingPlan[] {
  const kept = listKept().filter((item) => item.id !== openId);
  const found = signedIn ? findVisit() : null;
  const own = found && found.state !== "none" ? found.visit.plan : null;
  return own ? [{ id: VISIT_ID, plan: own, endsWithVisit: true }, ...kept] : kept;
}

function dropWaiting(id: string): void {
  if (id === VISIT_ID) clearVisit();
  else dropKept(id);
}

interface Opening {
  plan: PlanData;
  stage: PlanStage;
  keptId: string | null;
  awaySince: number | null;
  answers: FirstAnswers | null;
}

/** What someone without an account finds here. */
function openVisit(): Opening {
  // The sign-in ended while a change was on its way.
  const held = takeUnsaved();
  if (held && !keepPlan(held.plan)) holdUnsaved(held.planId, held.plan);

  const found = findVisit();
  const visit = found.state === "none" ? null : found.visit;
  const kept = visit?.keptId ? listKept().find((item) => item.id === visit.keptId) : undefined;
  const plan = kept?.plan ?? visit?.plan;
  return {
    plan: plan ?? getDefaultPlan(),
    stage: !plan ? "none" : found.state === "away" ? "away" : "ready",
    keptId: kept?.id ?? null,
    awaySince: found.state === "away" ? found.at : null,
    answers: found.state === "open" ? found.visit.answers : null,
  };
}

function openAtStart(): Opening {
  return pocketbaseAdapter.isAuthenticated()
    ? { plan: getDefaultPlan(), stage: "loading", keptId: null, awaySince: null, answers: null }
    : openVisit();
}

/** Writes the plan of someone without an account to where it is kept. */
function writeVisit(plan: PlanData, keptId: string | null): void {
  if (keptId) updateKept(keptId, plan);
  saveVisit(keptId ? { plan: null, keptId } : { plan, keptId: null });
}

export function usePlanStore(options: UsePlanStoreOptions = {}): PlanStore {
  const notifyRef = useRef(options.onNotify);
  useEffect(() => {
    notifyRef.current = options.onNotify;
  }, [options.onNotify]);

  const notify = useCallback((message: string, kind: NotifyKind = "success") => {
    notifyRef.current?.(message, kind);
  }, []);

  const [opening] = useState(openAtStart);
  const [history, setHistory] = useState<PlanHistoryState>(() => createPlanHistory(opening.plan));
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => pocketbaseAdapter.getUser());
  const [savedPlans, setSavedPlans] = useState<StoredPlan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [autoSave, setAutoSaveState] = useState<boolean>(readInitialAutoSave);
  const [stage, setStage] = useState<PlanStage>(opening.stage);
  const [keptId, setKeptId] = useState<string | null>(opening.keptId);
  const [awaySince, setAwaySince] = useState<number | null>(opening.awaySince);
  const [answers, setAnswers] = useState<FirstAnswers | null>(opening.answers);
  const [waiting, setWaiting] = useState<WaitingPlan[]>(() => readWaiting(false, opening.keptId));
  const [postponed, setPostponed] = useState(false);
  const [askedFor, setAskedFor] = useState(false);
  /** A plan that the person asked to put in the account they are signing in to. */
  const chosen = useRef<string | null>(null);
  /** Plans on their way to the account, so that none goes twice. */
  const moving = useRef(new Set<string>());
  /** This page is signing out by itself. Any other sign-out came from another tab. */
  const leaving = useRef(false);

  const [failedSaves, setFailedSaves] = useState(0);

  const plan = history.present;

  // What a save that ends later, or a page that closes, has to compare with.
  const latest = useRef({ plan, activePlanId, isDirty, currentUser, autoSave, stage, keptId });
  useEffect(() => {
    latest.current = { plan, activePlanId, isDirty, currentUser, autoSave, stage, keptId };
  });

  /** A change made while the save was under way still has to be saved. */
  const markSaved = useCallback((saved: PlanData) => {
    if (latest.current.plan !== saved) return;
    setIsDirty(false);
    dropUnsaved();
  }, []);

  const setAutoSave = useCallback((enabled: boolean) => {
    setAutoSaveState(enabled);
    try {
      localStorage.setItem(AUTOSAVE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  /** Back to what this device holds for someone without an account. */
  const reopen = useCallback(() => {
    const next = openVisit();
    setHistory((prev) => replacePlanState(prev, next.plan));
    setKeptId(next.keptId);
    setAwaySince(next.awaySince);
    setAnswers(next.answers);
    setSavedPlans([]);
    setActivePlanId(null);
    setIsDirty(false);
    setStage(next.stage);
    setWaiting(readWaiting(false, next.keptId));
    setPostponed(false);
  }, []);

  const dropSignIn = useCallback(() => {
    leaving.current = true;
    pocketbaseAdapter.logout();
    leaving.current = false;
    setCurrentUser(null);
  }, []);

  /** The server no longer knows this sign-in. The open change stays on the device until the person decides. */
  const keepAfterExpiry = useCallback((changed: PlanData) => {
    const found = findVisit();
    if (found.state !== "none" && found.visit.plan) keepPlan(found.visit.plan, undefined, "kept-visit");
    const id = keepPlan(changed);
    dropUnsaved();
    dropSignIn();
    setKeptId(id);
    writeVisit(changed, id);
    setWaiting(readWaiting(false, id));
    notify(`You were signed out. Your changes are ${id ? "on this device" : "only on this page"} until you sign in again`, "warning");
  }, [dropSignIn, notify]);

  // Without an account, the plan is kept for this visit only
  useEffect(() => {
    if (currentUser || stage !== "ready") return;
    const timer = setTimeout(() => writeVisit(plan, keptId), LOCAL_SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [currentUser, keptId, plan, stage]);

  // Notes that someone is here, and ends a visit to a home screen app that lay open for too long.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "hidden" || latest.current.stage === "away") return;
      if (!hasVisitExpired() || latest.current.keptId) touchVisit();
      else if (latest.current.currentUser) {
        clearVisit();
        setWaiting(readWaiting(true));
      } else endVisit();
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  // Listen to PocketBase auth changes
  useEffect(() => {
    return pocketbaseAdapter.onAuthChange((user) => {
      setCurrentUser(user);
      if (user || leaving.current || !latest.current.currentUser) return;
      if (latest.current.isDirty) keepPlan(latest.current.plan);
      dropUnsaved();
      reopen();
    });
  }, [reopen]);

  const refreshCloudPlans = useCallback(async (selectId?: string) => {
    if (!pocketbaseAdapter.isAuthenticated()) {
      setSavedPlans([]);
      setActivePlanId(null);
      if (latest.current.stage === "loading" || latest.current.stage === "unreachable") reopen();
      return;
    }

    setIsSyncing(true);
    setStage((current) => (current === "ready" && selectId === undefined ? current : "loading"));
    try {
      let list = await pocketbaseAdapter.listPlans();
      const isNew = list.length === 0;
      let opened = selectId;
      for (const item of readWaiting(true)) {
        if (moving.current.has(item.id)) continue;
        if (!list.some((saved) => samePlan(saved.plan, item.plan))) {
          // A new account starts with what was made before signing up.
          if (!isNew && chosen.current !== item.id) continue;
          moving.current.add(item.id);
          try {
            const saved = await pocketbaseAdapter.savePlan(item.plan, item.plan.settings.name);
            list = [saved, ...list];
            if (chosen.current === item.id) opened = saved.id;
          } finally {
            moving.current.delete(item.id);
          }
        }
        dropWaiting(item.id);
      }
      chosen.current = null;
      setKeptId(null);
      setWaiting(readWaiting(true));
      setSavedPlans(list);

      if (list.length > 0) {
        const held = takeUnsaved();
        const target = list.find((item) => item.id === (opened ?? held?.planId)) ?? list[0];
        const restored = held?.planId === target.id ? held.plan : null;
        setActivePlanId(target.id);
        setHistory((prev) => replacePlanState(prev, restored ?? target.plan));
        setIsDirty(restored !== null);
        setStage("ready");
      } else {
        setActivePlanId(null);
        setStage("none");
      }
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      if (isUnauthorizedError(error)) {
        if (latest.current.isDirty) keepPlan(latest.current.plan);
        dropSignIn();
        reopen();
        notify("Please sign in again", "warning");
        return;
      }
      setStage("unreachable");
    } finally {
      setIsSyncing(false);
    }
  }, [dropSignIn, notify, reopen]);

  // Fetch cloud plans when auth user changes (deferred to avoid synchronous setState in effect)
  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshCloudPlans();
    }, 0);
    return () => clearTimeout(timer);
  }, [currentUser, refreshCloudPlans]);

  const updatePlan = useCallback((nextOrUpdater: PlanData | ((current: PlanData) => PlanData)) => {
    setHistory((prev) => {
      const next = typeof nextOrUpdater === "function" ? nextOrUpdater(prev.present) : nextOrUpdater;
      return pushPlanState(prev, next);
    });
    setStage("ready");
    setIsDirty(true);
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      const next = undoPlanState(prev);
      if (next !== prev) setIsDirty(true);
      return next;
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      const next = redoPlanState(prev);
      if (next !== prev) setIsDirty(true);
      return next;
    });
  }, []);

  const savePlan = useCallback(async (overrideName?: string) => {
    const trimmedOverride = overrideName?.trim();
    const targetName = trimmedOverride && trimmedOverride.length > 0
      ? trimmedOverride
      : plan.settings.name;
    const targetPlan: PlanData = targetName !== plan.settings.name
      ? { ...plan, settings: { ...plan.settings, name: targetName } }
      : plan;

    if (targetPlan !== plan) {
      setHistory((prev) => pushPlanState(prev, targetPlan));
    }

    if (!currentUser) {
      writeVisit(targetPlan, keptId);
      setIsDirty(false);
      notify(PLACE_NOTES[keptId ? "kept" : isHomeScreenApp() ? "app" : "tab"], "warning");
      return;
    }

    setIsSyncing(true);
    try {
      const saved = await pocketbaseAdapter.savePlan(
        targetPlan,
        targetName,
        activePlanId ?? undefined,
      );
      setActivePlanId(saved.id);
      setSavedPlans((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        return exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev];
      });
      markSaved(targetPlan);
      setFailedSaves(0);
      notify("Saved", "success");
    } catch (error: unknown) {
      if (isUnauthorizedError(error)) {
        keepAfterExpiry(targetPlan);
        return;
      }
      notify(getErrorMessage(error, "The plan could not be saved"), "error");
    } finally {
      setIsSyncing(false);
    }
  }, [activePlanId, currentUser, keepAfterExpiry, keptId, markSaved, notify, plan]);

  /** Saves an open change now. True when nothing is left to save. */
  const saveOpenChange = useCallback(async (closing = false): Promise<boolean> => {
    const { plan: current, activePlanId: planId, isDirty: dirty, currentUser: user } = latest.current;
    if (!user || !dirty) return true;
    setIsSyncing(true);
    try {
      const saved = await pocketbaseAdapter.savePlan(current, current.settings.name, planId ?? undefined, closing);
      setSavedPlans((prev) => (planId ? prev.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...prev]));
      setActivePlanId(saved.id);
      setFailedSaves(0);
      markSaved(current);
      return true;
    } catch (error: unknown) {
      if (isAbortError(error)) return false;
      if (isUnauthorizedError(error)) {
        keepAfterExpiry(current);
        return false;
      }
      setFailedSaves((count) => {
        // Once is enough. It is tried again until it works.
        if (count === 0) notify("Your last change isn't saved yet. We keep trying", "warning");
        return count + 1;
      });
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [keepAfterExpiry, markSaved, notify]);

  // Saves a second after the last change, for signed-in people editing a saved plan
  useEffect(() => {
    if (!autoSave || !currentUser || !isDirty || isSyncing) return;
    const delay = Math.min(MAX_RETRY_MS, CLOUD_AUTOSAVE_DEBOUNCE_MS * 2 ** failedSaves);
    const timer = setTimeout(() => void saveOpenChange(), delay);
    return () => clearTimeout(timer);
  }, [autoSave, currentUser, failedSaves, isDirty, isSyncing, plan, saveOpenChange]);

  // A phone may close the page at any time after it is hidden, without another word.
  useEffect(() => {
    const onHide = () => {
      const { plan: current, activePlanId: planId, isDirty: dirty, currentUser: user, autoSave: auto, stage: at, keptId: kept } = latest.current;
      if (!user && at === "ready") writeVisit(current, kept);
      else if (at !== "away") touchVisit();
      if (!user || !planId || !dirty) return;
      holdUnsaved(planId, current);
      if (auto) void saveOpenChange(true);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") onHide(); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [saveOpenChange]);

  /** Before another plan is opened: true when the open one is safe. */
  const settleOpenPlan = useCallback(async (): Promise<boolean> => {
    if (!latest.current.autoSave && latest.current.currentUser && latest.current.activePlanId && latest.current.isDirty) {
      notify("Save or undo your changes first", "warning");
      return false;
    }
    return saveOpenChange();
  }, [notify, saveOpenChange]);

  const saveAsNew = useCallback(async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || !(await settleOpenPlan())) return;

    const nextPlan: PlanData = {
      ...plan,
      settings: { ...plan.settings, name: trimmed },
    };

    if (!currentUser) {
      setHistory((prev) => replacePlanState(prev, nextPlan));
      setActivePlanId(null);
      setKeptId(null);
      writeVisit(nextPlan, null);
      setIsDirty(false);
      notify(`"${trimmed}" is open now`, "success");
      return;
    }

    setIsSyncing(true);
    try {
      const saved = await pocketbaseAdapter.savePlan(nextPlan, trimmed);
      setSavedPlans((prev) => [saved, ...prev]);
      setActivePlanId(saved.id);
      setHistory((prev) => replacePlanState(prev, saved.plan));
      setIsDirty(false);
      notify(`"${trimmed}" is open now`, "success");
    } catch (error: unknown) {
      notify(getErrorMessage(error, "The copy could not be saved"), "error");
    } finally {
      setIsSyncing(false);
    }
  }, [currentUser, notify, plan, settleOpenPlan]);

  const renamePlan = useCallback(async (newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;

    const nextPlan: PlanData = {
      ...plan,
      settings: { ...plan.settings, name: trimmed },
    };
    setHistory((prev) => pushPlanState(prev, nextPlan));

    if (!currentUser || !activePlanId) {
      if (!currentUser) writeVisit(nextPlan, keptId);
      setIsDirty(false);
      notify("Renamed", "success");
      return;
    }

    setIsSyncing(true);
    try {
      const saved = await pocketbaseAdapter.savePlan(nextPlan, trimmed, activePlanId);
      setSavedPlans((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      setIsDirty(false);
      notify("Renamed", "success");
    } catch (error: unknown) {
      notify(getErrorMessage(error, "The plan could not be renamed"), "error");
    } finally {
      setIsSyncing(false);
    }
  }, [activePlanId, currentUser, keptId, notify, plan]);

  const startPlan = useCallback(async (next: PlanData) => {
    if (!currentUser) {
      // Undo brings back the plan that was open before.
      setHistory((prev) => (stage === "ready" ? pushPlanState(prev, next) : replacePlanState(prev, next)));
      setKeptId(null);
      saveVisit({ plan: next, keptId: null, answers: null });
      setAnswers(null);
      setWaiting(readWaiting(false));
      setStage("ready");
      return true;
    }

    if (!(await settleOpenPlan())) return false;
    setIsSyncing(true);
    try {
      const saved = await pocketbaseAdapter.savePlan(next, next.settings.name);
      setSavedPlans((prev) => [saved, ...prev]);
      setActivePlanId(saved.id);
      setHistory((prev) => replacePlanState(prev, saved.plan));
      setIsDirty(false);
      setStage("ready");
      return true;
    } catch (error: unknown) {
      notify(getErrorMessage(error, "The plan could not be saved"), "error");
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [currentUser, notify, settleOpenPlan, stage]);

  const addWaiting = useCallback(async (id: string) => {
    const item = waiting.find((entry) => entry.id === id);
    if (!item || moving.current.has(id)) return;
    moving.current.add(id);
    try {
      if (!(await startPlan(item.plan))) return;
      dropWaiting(id);
      setWaiting(readWaiting(true));
      notify("The plan is in your account now", "success");
    } finally {
      moving.current.delete(id);
    }
  }, [notify, startPlan, waiting]);

  const addWaitingAfterSignIn = useCallback((id: string | null) => {
    chosen.current = id;
  }, []);

  const openWaiting = useCallback((id: string) => {
    const item = waiting.find((entry) => entry.id === id);
    if (!item || currentUser || stage === "ready") return;
    setHistory((prev) => replacePlanState(prev, item.plan));
    setKeptId(id);
    writeVisit(item.plan, id);
    setWaiting(readWaiting(false, id));
    setStage("ready");
  }, [currentUser, stage, waiting]);

  const eraseWaiting = useCallback((id: string) => {
    dropWaiting(id);
    setWaiting(readWaiting(currentUser !== null, keptId));
  }, [currentUser, keptId]);

  const postponeWaiting = useCallback(() => {
    setPostponed(true);
    setAskedFor(false);
  }, []);
  const askAgain = useCallback(() => {
    setPostponed(false);
    setAskedFor(true);
  }, []);

  const carryOn = useCallback(() => {
    touchVisit();
    setAwaySince(null);
    setStage("ready");
  }, []);

  const eraseOpenPlan = useCallback(() => {
    if (keptId) dropKept(keptId);
    dropUnsaved();
    endVisit();
  }, [keptId]);

  const saveAnswers = useCallback((next: FirstAnswers) => {
    if (!currentUser) saveVisit({ answers: next });
  }, [currentUser]);

  const deleteActivePlan = useCallback(async () => {
    if (!currentUser || !activePlanId) return;

    setIsSyncing(true);
    try {
      await pocketbaseAdapter.deletePlan(activePlanId);
      notify("Plan deleted", "warning");
      await refreshCloudPlans();
    } catch (error: unknown) {
      notify(getErrorMessage(error, "The plan could not be deleted"), "error");
    } finally {
      setIsSyncing(false);
    }
  }, [activePlanId, currentUser, notify, refreshCloudPlans]);

  const selectPlan = useCallback(async (id: string): Promise<boolean> => {
    const target = savedPlans.find((item) => item.id === id);
    if (!target || !(await settleOpenPlan())) return false;
    setActivePlanId(target.id);
    setHistory((prev) => replacePlanState(prev, target.plan));
    setIsDirty(false);
    return true;
  }, [savedPlans, settleOpenPlan]);

  const exportPlanJson = useCallback(() => {
    downloadPlanJson(plan);
    notify("Downloaded", "success");
  }, [notify, plan]);

  const importPlanJson = useCallback((raw: string): boolean => {
    const parsed = parsePlanImport(raw);
    if (!parsed.ok) {
      notify(`That file can't be opened. ${parsed.error}`, "error");
      return false;
    }
    setHistory((prev) => pushPlanState(prev, parsed.plan));
    // A plan that waits for a decision isn't written over by a file.
    if (!currentUser) setKeptId(null);
    setStage("ready");
    setIsDirty(true);
    notify(`"${parsed.plan.settings.name}" is open now`, "success");
    return true;
  }, [currentUser, notify]);

  const login = useCallback(async (email: string, password: string) => {
    if (stage === "ready" && !currentUser) writeVisit(plan, keptId);
    const user = await pocketbaseAdapter.login(email, password);
    setStage("loading");
    setCurrentUser(user);
  }, [currentUser, keptId, plan, stage]);

  const signup = useCallback(async (email: string, password: string, passwordConfirm: string) => {
    if (stage === "ready" && !currentUser) writeVisit(plan, keptId);
    const user = await pocketbaseAdapter.signup(email, password, passwordConfirm);
    setStage("loading");
    setCurrentUser(user);
  }, [currentUser, keptId, plan, stage]);

  const logout = useCallback(async (how: "check" | "save" | "leave" = "check") => {
    if (how !== "leave") {
      // A change that was held before a reload is still waiting for a server that can't be reached.
      const held = latest.current.isDirty ? null : peekUnsaved();
      if (held) {
        if (how === "check") return false;
        try {
          await pocketbaseAdapter.savePlan(held.plan, held.plan.settings.name, held.planId);
          dropUnsaved();
        } catch (error: unknown) {
          notify(getErrorMessage(error, "The plan could not be saved"), "error");
          return false;
        }
      }
      if (how === "check" && latest.current.isDirty && !latest.current.autoSave) return false;
      if (!(await saveOpenChange())) {
        // A sign-in that ran out keeps the change in this browser, and the person is signed out already.
        return !pocketbaseAdapter.isAuthenticated();
      }
    }
    dropUnsaved();
    dropSignIn();
    reopen();
    notify("Signed out", "success");
    return true;
  }, [dropSignIn, notify, reopen, saveOpenChange]);

  const downloadUnsaved = useCallback(() => {
    downloadPlanJson(latest.current.isDirty ? latest.current.plan : peekUnsaved()?.plan ?? latest.current.plan);
  }, []);

  const syncStatus: SyncStatus = isSyncing
    ? "syncing"
    : !currentUser || !activePlanId
      ? "offline"
      : isDirty
        ? "unsaved"
        : "saved";

  return {
    plan,
    stage,
    place: currentUser ? "account" : keptId ? "kept" : isHomeScreenApp() ? "app" : "tab",
    awaySince,
    carryOn,
    eraseOpenPlan,
    answers,
    saveAnswers,
    waiting,
    askWaiting: waiting.length > 0 && (askedFor || (!postponed && (stage === "none" || (currentUser !== null && stage === "ready")))),
    postponeWaiting,
    askAgain,
    openWaiting,
    addWaiting,
    addWaitingAfterSignIn,
    eraseWaiting,
    startPlan,
    reload: refreshCloudPlans,
    canUndo: canUndoHistory(history),
    canRedo: canRedoHistory(history),
    currentUser,
    savedPlans,
    activePlanId,
    syncStatus,
    autoSave,
    setAutoSave,
    updatePlan,
    undo,
    redo,
    savePlan,
    saveAsNew,
    renamePlan,
    deleteActivePlan,
    selectPlan,
    exportPlanJson,
    importPlanJson,
    login,
    signup,
    logout,
    downloadUnsaved,
  };
}
