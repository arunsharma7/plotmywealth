import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adoptVersion, applyChanges, describeChanges, isExamplePlan, runProjection, savedExampleResult, snapshotsToday, successOf, type FirstAnswers } from "./engine";
import { useSimulation } from "./engine/useSimulationWorker";
import { AbroadView } from "./features/abroad/AbroadView";
import { AccountView } from "./features/account/AccountView";
import { AuthView } from "./features/auth/AuthView";
import { CashFlowView } from "./features/cashflow/CashFlowView";
import { ExplainPanel } from "./features/explain/ExplainPanel";
import { EXPLAIN_TITLES, type ExplainTopic } from "./features/explain/topics";
import { HomeView } from "./features/home/HomeView";
import { LeverPanel } from "./features/home/LeverPanel";
import { CompareView } from "./features/compare/CompareView";
import { ChangeImpact } from "./features/inspector/ChangeImpact";
import { ItemInspector } from "./features/inspector/ItemInspector";
import { YearInspector } from "./features/inspector/YearInspector";
import { MilestonesView } from "./features/milestones/MilestonesView";
import { entryFromPath, guideFromPath, PAGES, pageFromPath, PLAN_PAGES, type EntryId, type PageId } from "./features/pages";
import { PartView } from "./features/plan/PartView";
import { PlanLayout } from "./features/plan/PlanNav";
import { PlanView } from "./features/plan/PlanView";
import { YouView } from "./features/plan/YouView";
import { PlansView } from "./features/plans/PlansView";
import { AssumptionsView } from "./features/settings/AssumptionsView";
import { IdleCashNotice } from "./features/IdleCashNotice";
import { PLACE_WORDS } from "./features/placeWords";
import { ShortfallNotice } from "./features/ShortfallNotice";
import { EraseDialog } from "./features/account/EraseDialog";
import { SignOutDialog } from "./features/account/SignOutDialog";
import { MoreView } from "./features/shell/MoreView";
import { WorkbenchShell } from "./features/shell/WorkbenchShell";
import { StressTestView } from "./features/simulations/StressTestView";
import { AwayView } from "./features/start/AwayView";
import { EntryFrame } from "./features/start/EntryFrame";
import { StartView } from "./features/start/StartView";
import { WaitingPlanView } from "./features/start/WaitingPlanView";
import { WelcomeView } from "./features/start/WelcomeView";
import type { EditableItemType, InspectorTarget, ItemPreset, ToastMessage } from "./features/types";
import { EstateView } from "./features/estate/EstateView";
import { GUIDES } from "./features/help/guides";
import { HelpView } from "./features/help/HelpView";
import { problemReport } from "./features/help/problemReport";
import { ReportsView } from "./features/reports/ReportsView";
import { GainsView } from "./features/taxes/GainsView";
import { HealthView } from "./features/taxes/HealthView";
import { RothView } from "./features/taxes/RothView";
import { TaxesView } from "./features/taxes/TaxesView";
import { WithdrawalsView } from "./features/withdrawals/WithdrawalsView";
import { WhatIfView } from "./features/whatif/WhatIfView";
import type { PlanChanges, PlanData } from "./types";
import { downloadText } from "./storage";
import { HAS_ACCOUNTS } from "./edition";
import { usePlanStore } from "./state/usePlanStore";
import { Button, CommandPalette, Page, type CommandItem } from "./ui/components";
import { useRoute } from "./ui/router";
import { useTheme } from "./ui/theme";
import { ThemeProvider } from "./ui/ThemeContext";
import "./index.css";

const ITEM_TITLES: Record<EditableItemType, string> = {
  account: "Account",
  income: "Income",
  expense: "Spending",
  asset: "Something you own",
  liability: "Debt",
  flow: "Rule",
};

/** The page that lists each kind of thing. */
const ITEM_PAGE: Record<EditableItemType, PageId> = {
  account: "accounts", income: "income", expense: "spending", asset: "property", liability: "property", flow: "saving",
};

function WorkbenchApp() {
  const [path, setPath] = useRoute();
  const page = pageFromPath(path);
  const [opened, setOpened] = useState<{ target: InspectorTarget; on: PageId } | null>(null);
  // A panel belongs to its page, so the browser's back button closes it too.
  const inspector = opened?.on === page ? opened.target : null;
  const setInspector = useCallback((target: InspectorTarget, on: PageId = page) => setOpened({ target, on }), [page]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** What is being tried on What if. It stays while other pages are open. */
  const [mix, setMix] = useState<{ changes: PlanChanges; from: string | null }>({ changes: {}, from: null });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const { setTheme, toggleAppearance } = useTheme();

  const notify = useCallback((text: string, kind: ToastMessage["kind"] = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  const store = usePlanStore({ onNotify: notify });
  const { plan, logout } = store;
  const [signOutBlocked, setSignOutBlocked] = useState(false);
  const [erasing, setErasing] = useState(false);
  /** The five sentences as last typed, so that leaving the page and coming back loses nothing. */
  const [typed, setTyped] = useState<FirstAnswers | null>(null);
  const signOut = useCallback((how?: "check" | "save" | "leave") => {
    void logout(how).then((done) => {
      setSignOutBlocked(!done);
      if (done) setTyped(null);
    });
  }, [logout]);
  const { savedPlans, activePlanId } = store;
  const otherPlans = useMemo(() => savedPlans.filter((item) => item.id !== activePlanId), [savedPlans, activePlanId]);
  const snapshots = useMemo(() => snapshotsToday(runProjection(plan), plan.settings), [plan]);
  const { result: simulation, isRunning, isFilling, error: simulationError } = useSimulation(plan, { full: true });

  // Someone without a plan of their own starts at the welcome page.
  const asked = entryFromPath(path);
  const entry: EntryId | null = asked ?? (store.stage === "none" && path === "" ? (store.currentUser || store.answers ? "start" : "welcome") : null);
  const example = isExamplePlan(plan);
  // Home needs only the yearly figures. The other pages wait for the runs behind them.
  const ready = useMemo(() => (simulation.years.length > 0 && !isFilling ? null : savedExampleResult(plan)), [simulation, isFilling, plan]);
  const success = successOf(ready ?? simulation);

  const open = useCallback((next: EntryId) => {
    setInspector(null);
    setPath(next);
  }, [setInspector, setPath]);

  const go = useCallback((next: PageId) => {
    setInspector(null);
    setPath(next);
  }, [setInspector, setPath]);

  const explain = useCallback((topic: ExplainTopic) => setInspector({ kind: "explain", topic }), [setInspector]);

  const setSettings = useCallback(
    (settings: PlanData["settings"]) => store.updatePlan((current) => ({ ...current, settings })),
    [store],
  );

  const saveVersion = useCallback((name: string, changes: PlanChanges, id: string | null = null) => {
    store.updatePlan((current) => {
      const versions = current.versions ?? [];
      const version = { id: id ?? crypto.randomUUID?.() ?? `v-${Date.now()}`, name, changes };
      return { ...current, versions: versions.some((item) => item.id === id) ? versions.map((item) => (item.id === id ? version : item)) : [...versions, version] };
    });
    setMix({ changes: {}, from: null });
    go("compare");
    notify(`"${name}" is saved as a version`);
  }, [go, notify, store]);

  const putChanges = useCallback((changes: PlanChanges) => {
    store.updatePlan((current) => applyChanges(current, changes));
    notify("Your plan has changed. Undo takes it back");
  }, [notify, store]);
  const keepChanges = useCallback((changes: PlanChanges) => {
    saveVersion(describeChanges(changes)[0]?.slice(0, 60) ?? "Version", changes);
  }, [saveVersion]);

  const openAddItem = useCallback((itemType: EditableItemType, preset?: ItemPreset) => {
    setInspector({ kind: "item", itemType, itemId: null, preset });
  }, [setInspector]);

  const openEditItem = useCallback((itemType: EditableItemType, itemId: string) => {
    setInspector({ kind: "item", itemType, itemId });
  }, [setInspector]);

  const openYear = useCallback((year: number) => {
    setInspector({ kind: "year", year });
  }, [setInspector]);

  // A timeline pin opens the item on the page that owns it, with its panel ready.
  const openTimelineItem = useCallback((itemType: EditableItemType, itemId: string) => {
    const on = ITEM_PAGE[itemType];
    setInspector({ kind: "item", itemType, itemId }, on);
    if (on !== page) setPath(on);
  }, [page, setInspector, setPath]);

  // Global keyboard shortcuts: Cmd/Ctrl+K, Z, Shift+Z, S, Esc
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const inEditable = target !== null && (
        target.tagName === "INPUT"
        || target.tagName === "TEXTAREA"
        || target.tagName === "SELECT"
        || target.isContentEditable
      );

      if (mod && key === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (mod && key === "s") {
        event.preventDefault();
        void store.savePlan();
        return;
      }

      if (mod && key === "z" && !inEditable) {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }

      if (event.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else if (inspector !== null) setInspector(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspector, paletteOpen, setInspector, store]);

  const commands = useMemo<CommandItem[]>(() => {
    const add = (type: EditableItemType, label: string): CommandItem => ({
      id: `add-${type}`, group: "Add", label, run: () => { go(ITEM_PAGE[type]); setInspector({ kind: "item", itemType: type, itemId: null }, ITEM_PAGE[type]); },
    });
    return [
      ...Object.values(PAGES).filter((info) => info.id !== "more").map((info) => ({
        id: `go-${info.id}`, group: "Go to", label: info.title, keywords: info.id === "stress-test" ? "scenarios futures simulation" : undefined, run: () => go(info.id),
      })),
      { id: "go-welcome", group: "Go to", label: "Welcome page", keywords: "start landing home example", run: () => open("welcome") },
      ...GUIDES.map((guide) => ({ id: `guide-${guide.id}`, group: "Guides", label: guide.title, keywords: guide.keywords, run: () => setPath(`help/${guide.id}`) })),
      ...([
        ["account", plan.accounts.map((item) => [item.id, item.accountName])], ["income", plan.income.map((item) => [item.id, item.name])],
        ["expense", plan.expenses.map((item) => [item.id, item.name])], ["asset", plan.realAssets.map((item) => [item.id, item.name])],
        ["liability", plan.liabilities.map((item) => [item.id, item.name])],
      ] as [EditableItemType, [string, string][]][]).flatMap(([itemType, items]) => items.map(([itemId, label]) => ({
        id: `item-${itemType}-${itemId}`, group: "In your plan", label: label || "Without a name",
        run: () => { go(ITEM_PAGE[itemType]); setInspector({ kind: "item" as const, itemType, itemId }, ITEM_PAGE[itemType]); },
      }))),
      add("account", "Add an account"),
      add("income", "Add income"),
      add("expense", "Add spending"),
      add("asset", "Add something you own"),
      add("liability", "Add a debt"),
      add("flow", "Add a saving or withdrawal rule"),
      { id: "act-save", group: "Plan", label: "Save now", hint: "⌘S", run: () => void store.savePlan() },
      { id: "act-undo", group: "Plan", label: "Undo", hint: "⌘Z", run: () => store.undo() },
      { id: "act-redo", group: "Plan", label: "Redo", hint: "⌘⇧Z", run: () => store.redo() },
      { id: "act-exp", group: "Plan", label: "Download the plan as a file", keywords: "export json backup", run: () => store.exportPlanJson() },
      ...(store.currentUser || store.stage !== "ready" ? [] : [
        { id: "act-erase", group: "Plan", label: "Erase this plan now", keywords: "delete clear privacy shared", run: () => setErasing(true) },
      ]),
      store.currentUser
        ? { id: "act-logout", group: "Account", label: "Sign out", run: () => signOut() }
        : { id: "act-login", group: "Account", label: "Sign in or create an account", run: () => open("sign-in") },
    ].filter((item) => HAS_ACCOUNTS || item.group !== "Account").concat([
      { id: "thm-nb", group: "Look", label: "Notebook theme", run: () => setTheme("notebook") },
      { id: "thm-ch", group: "Look", label: "Chalk theme", run: () => setTheme("chalk") },
      { id: "thm-tog", group: "Look", label: "Switch between light and dark", run: () => toggleAppearance() },
    ]);
  }, [go, open, plan, setInspector, setPath, setTheme, signOut, store, toggleAppearance]);

  const selectedYear = inspector?.kind === "year" ? inspector.year : null;

  let panel: { title: string; subtitle?: string; content: ReactNode; footer?: ReactNode } = { title: "", content: null };
  if (inspector?.kind === "year") {
    panel = {
      title: `${inspector.year}`,
      subtitle: `Age ${snapshots.find((item) => item.year === inspector.year)?.age ?? "–"}, with average returns`,
      content: <YearInspector year={inspector.year} plan={plan} snapshots={snapshots} onSelectYear={openYear} />,
    };
  } else if (inspector?.kind === "item") {
    panel = {
      title: `${inspector.itemId ? "Change" : "Add"}: ${ITEM_TITLES[inspector.itemType].toLowerCase()}`,
      content: (
        <ItemInspector
          key={`${inspector.itemType}-${inspector.itemId ?? "new"}-${inspector.preset ?? ""}`}
          itemType={inspector.itemType}
          itemId={inspector.itemId}
          preset={inspector.preset}
          plan={plan}
          onUpdatePlan={store.updatePlan}
          onClose={() => setInspector(null)}
        />
      ),
      footer: <ChangeImpact key={`${inspector.itemType}-${inspector.itemId ?? "new"}`} success={success} isRunning={isRunning || isFilling} />,
    };
  } else if (inspector?.kind === "explain") {
    panel = {
      title: EXPLAIN_TITLES[inspector.topic],
      content: <ExplainPanel topic={inspector.topic} plan={plan} snapshots={snapshots} />,
    };
  } else if (inspector?.kind === "lever") {
    const { lever } = inspector;
    panel = {
      title: lever.label,
      content: (
        <LeverPanel
          lever={lever}
          onApply={() => {
            store.updatePlan(lever.plan);
            setInspector(null);
            notify("It's in your plan. Undo takes it back");
          }}
          onVersion={() => saveVersion(lever.label, lever.changes)}
        />
      ),
    };
  }

  const toastList = (
    <>
      {signOutBlocked && (
        <SignOutDialog
          onRetry={() => signOut("save")}
          onDownload={() => {
            store.downloadUnsaved();
            signOut("leave");
          }}
          onLeave={() => signOut("leave")}
          onStay={() => setSignOutBlocked(false)}
        />
      )}
      {erasing && (
        <EraseDialog name={plan.settings.name} onDownload={store.exportPlanJson} onErase={store.eraseOpenPlan} onKeep={() => setErasing(false)} />
      )}
      <div className="pmw-toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`pmw-toast pmw-toast-${toast.kind}`}>
            <span aria-hidden="true">
              {toast.kind === "success" ? "✓" : toast.kind === "error" ? "!" : "▲"}
            </span>
            <span>{toast.text}</span>
          </div>
        ))}
      </div>
    </>
  );

  if (store.stage === "away") return <AwayView since={store.awaySince ?? 0} onCarryOn={store.carryOn} onErase={store.eraseOpenPlan} />;

  // What the name at the top left opens before the app itself: the open plan, or the welcome page without one.
  const home = () => (store.stage === "ready" ? go("home") : open("welcome"));
  const [waiting] = store.waiting;
  const signIn = HAS_ACCOUNTS ? () => open("sign-in") : null;
  if (store.askWaiting && !asked) {
    return (
      <>
        <WaitingPlanView
          key={waiting.id}
          item={waiting}
          signedIn={store.currentUser !== null}
          onAdd={!signIn ? null : () => {
            if (store.currentUser) {
              void store.addWaiting(waiting.id).then(() => go("home"));
              return;
            }
            store.addWaitingAfterSignIn(waiting.id);
            signIn();
          }}
          onOpen={store.currentUser || store.stage === "ready" ? null : () => {
            store.openWaiting(waiting.id);
            go("home");
          }}
          onErase={() => store.eraseWaiting(waiting.id)}
          onLater={store.postponeWaiting}
          onHome={() => {
            store.postponeWaiting();
            home();
          }}
        />
        {toastList}
      </>
    );
  }

  if (entry) {
    const leave = () => go("home");
    return (
      <>
        {entry === "welcome" && <WelcomeView hasPlan={store.stage === "ready" && !example} signedIn={store.currentUser !== null} onOpen={open} onHome={store.stage === "ready" ? home : undefined} onLeave={leave} />}
        {entry === "start" && (
          <StartView
            replaces={store.stage === "ready" && !example ? plan.settings.name : null}
            planName={store.savedPlans.length > 0 ? `Plan ${store.savedPlans.length + 1}` : "My first plan"}
            signedIn={store.currentUser !== null}
            answers={typed ?? store.answers}
            onAnswers={(next) => {
              setTyped(next);
              store.saveAnswers(next);
            }}
            onDone={(next) => void store.startPlan(next).then((done) => {
              if (!done) return;
              setTyped(null);
              leave();
            })}
            onFile={(raw) => { if (store.importPlanJson(raw)) leave(); }}
            onHome={home}
            onLeave={store.stage === "ready" ? leave : store.currentUser ? null : () => open("welcome")}
            onSignIn={signIn}
          />
        )}
        {HAS_ACCOUNTS && (entry === "sign-in" || entry === "sign-up" || entry === "forgot") && (
          <AuthView
            key={entry}
            mode={entry}
            hasPlan={store.stage === "ready" && !example && !store.currentUser}
            onSignIn={async (email, password) => { await store.login(email, password); setPath(""); }}
            onSignUp={async (email, password) => { await store.signup(email, password, password); setPath(""); }}
            onOpen={open}
            onHome={() => {
              store.addWaitingAfterSignIn(null);
              home();
            }}
            onLeave={() => {
              store.addWaitingAfterSignIn(null);
              if (store.stage === "none") setPath("");
              else leave();
            }}
          />
        )}
        {toastList}
      </>
    );
  }

  if (store.stage === "loading" || store.stage === "unreachable") {
    return (
      <EntryFrame onHome={home}>
        <div className="pmw-entry-form">
          {store.stage === "loading"
            ? <p className="pmw-lead" role="status">Opening your plans</p>
            : (
              <Page title="We can't reach the server" lead="Your plans are safe there. Check that the server is running and that you're on the same network.">
                <div className="pmw-actions">
                  <Button variant="primary" onClick={() => void store.reload()}>Try again</Button>
                  <Button onClick={() => signOut()}>Work without it</Button>
                </div>
              </Page>
            )}
        </div>
        {toastList}
      </EntryFrame>
    );
  }

  return (
    <>
      <WorkbenchShell
        page={page}
        onGo={go}
        onWelcome={() => open("welcome")}
        planName={plan.settings.name}
        syncStatus={store.syncStatus}
        place={store.place}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onUndo={store.undo}
        onRedo={store.redo}
        onSave={() => void store.savePlan()}
        onOpenSearch={() => setPaletteOpen(true)}
        currentUser={store.currentUser}
        onSignIn={signIn}
        onSignOut={() => signOut()}
        inspectorOpen={inspector !== null}
        inspectorTitle={panel.title}
        inspectorSubtitle={panel.subtitle}
        onCloseInspector={() => setInspector(null)}
        inspectorContent={panel.content}
        inspectorFooter={panel.footer}
      >
        {(page === "home" || page === "plan" || page === "cash-flow") && <ShortfallNotice snapshots={snapshots} />}
        {page === "home" && (
          <HomeView
            plan={plan}
            snapshots={snapshots}
            simulation={ready ?? simulation}
            isRunning={isRunning && !ready}
            error={simulationError}
            selectedYear={selectedYear}
            onSelectYear={openYear}
            onExplain={explain}
            onOpenLever={(lever) => setInspector({ kind: "lever", lever })}
            onGo={go}
            onEditItem={(itemType, itemId) => setInspector({ kind: "item", itemType, itemId }, ITEM_PAGE[itemType])}
            keep={store.currentUser ? null : { text: PLACE_WORDS[store.place].text, onSignUp: HAS_ACCOUNTS ? () => open("sign-up") : null, onDownload: store.exportPlanJson }}
            onStart={() => open("start")}
            onGuessesChecked={() => store.updatePlan((current) => ({ ...current, settings: { ...current.settings, guesses: undefined } }))}
          />
        )}
        {(PLAN_PAGES as readonly PageId[]).includes(page) && (
          <PlanLayout page={page} plan={plan} onGo={go}>
            {page === "plan" && <PlanView plan={plan} snapshots={snapshots} selectedYear={selectedYear} onSelectYear={openYear} onGo={go} onEditItem={openTimelineItem} />}
            {page === "you" && <YouView settings={plan.settings} onChange={setSettings} onGo={go} />}
            {(page === "income" || page === "spending" || page === "accounts" || page === "property" || page === "saving") && (
              <PartView
                part={page}
                plan={plan}
                onAdd={openAddItem}
                onEdit={openEditItem}
                onAddSpending={(items) => {
                  store.updatePlan((current) => ({ ...current, expenses: [...current.expenses, ...items] }));
                  notify(`Added ${items.length} ${items.length === 1 ? "line" : "lines"}. Undo takes them back`);
                }}
                onProblem={(message) => notify(message, "error")}
                onGo={go}
              />
            )}
            {page === "assumptions" && <AssumptionsView plan={plan} onChange={setSettings} />}
            {page === "abroad" && <AbroadView plan={plan} snapshots={snapshots} simulation={simulation} onChange={setSettings} />}
            {page === "milestones" && <MilestonesView snapshots={snapshots} settings={plan.settings} plan={plan} onChange={setSettings} onUpdatePlan={store.updatePlan} onSelectYear={openYear} onGo={go} onEditItem={openTimelineItem} />}
          </PlanLayout>
        )}
        {page === "cash-flow" && (
          <CashFlowView plan={plan} snapshots={snapshots} selectedYear={selectedYear} onSelectYear={openYear} />
        )}
        {page === "stress-test" && (
          <StressTestView
            plan={plan}
            simulation={simulation}
            isRunning={isRunning}
            isFilling={isFilling}
            error={simulationError}
            selectedYear={selectedYear}
            onSelectYear={openYear}
            onExplain={explain}
            onGo={go}
          />
        )}
        {(["taxes", "roth", "gains", "withdrawals", "what-if", "compare"] as PageId[]).includes(page) && (
          <IdleCashNotice
            advice={page !== "what-if" && page !== "compare"}
            plan={plan}
            mix={mix.changes}
            onInvest={() => {
              setSettings({ ...plan.settings, surplus: "brokerage" });
              notify("Leftover money is invested now. Undo takes it back");
            }}
          />
        )}
        {page === "taxes" && <TaxesView plan={plan} snapshots={snapshots} onGo={go} />}
        {page === "roth" && <RothView plan={plan} onGo={go} onUse={(money) => putChanges({ money })} onVersion={(money) => keepChanges({ money })} />}
        {page === "health" && <HealthView plan={plan} snapshots={snapshots} onChange={setSettings} onGo={go} />}
        {page === "gains" && <GainsView plan={plan} onGo={go} onUse={(money) => putChanges({ money })} onVersion={(money) => keepChanges({ money })} />}
        {page === "withdrawals" && (
          <WithdrawalsView
            plan={plan}
            snapshots={snapshots}
            simulation={simulation}
            onSelectYear={openYear}
            onSettings={setSettings}
            onUse={putChanges}
            onVersion={keepChanges}
          />
        )}
        {page === "estate" && (
          <EstateView
            plan={plan}
            snapshots={snapshots}
            simulation={simulation}
            onSettings={setSettings}
            onPlan={(next) => store.updatePlan(() => next)}
            onVersion={keepChanges}
            onGo={go}
            onSelectYear={openYear}
          />
        )}
        {page === "reports" && <ReportsView plan={plan} snapshots={snapshots} simulation={simulation} onExportJson={store.exportPlanJson} />}
        {page === "help" && (
          <HelpView
            key={path}
            guideId={guideFromPath(path)}
            onOpenGuide={(id) => setPath(id === "" ? "help" : `help/${id}`)}
            onGo={go}
            onExplain={() => explain("success")}
            onReport={() => downloadText(problemReport(plan, page, store.currentUser !== null), "plotmywealth-report.json", "application/json")}
          />
        )}
        {page === "what-if" && (
          <WhatIfView
            plan={plan}
            simulation={simulation}
            mix={mix.changes}
            onMix={(changes) => setMix((current) => ({ ...current, changes }))}
            editing={plan.versions?.find((item) => item.id === mix.from) ?? null}
            onSave={(name) => saveVersion(name, mix.changes, mix.from)}
            onUse={() => {
              store.updatePlan((current) => applyChanges(current, mix.changes));
              setMix({ changes: {}, from: null });
              notify("It's in your plan. Undo takes it back");
            }}
          />
        )}
        {page === "compare" && (
          <CompareView
            plan={plan}
            simulation={simulation}
            otherPlans={otherPlans}
            onNewVersion={() => {
              setMix({ changes: {}, from: null });
              go("what-if");
            }}
            onEditVersion={(id) => {
              setMix({ changes: plan.versions?.find((item) => item.id === id)?.changes ?? {}, from: id });
              go("what-if");
            }}
            onUseVersion={(id) => {
              store.updatePlan((current) => adoptVersion(current, id));
              notify("That's your plan now. Undo takes it back");
            }}
            onDeleteVersion={(id) => {
              store.updatePlan((current) => ({ ...current, versions: current.versions?.filter((item) => item.id !== id) }));
              notify("Removed. Undo brings it back");
            }}
            onSaveLever={(lever) => saveVersion(lever.label, lever.changes)}
          />
        )}
        {page === "plans" && (
          <PlansView
            currentUser={store.currentUser}
            activePlanName={plan.settings.name}
            activePlanId={store.activePlanId}
            savedPlans={store.savedPlans}
            onSelectPlan={(id) => void store.selectPlan(id).then((opened) => { if (opened) go("home"); })}
            onRenamePlan={(name) => void store.renamePlan(name)}
            onSaveAsNew={(name) => void store.saveAsNew(name)}
            onStart={() => open("start")}
            onWelcome={() => open("welcome")}
            place={store.place}
            waiting={store.waiting}
            onDecide={store.askAgain}
            onErase={() => setErasing(true)}
            versions={plan.versions?.length ?? 0}
            onCompare={() => go("compare")}
            onDeletePlan={() => void store.deleteActivePlan()}
            onExportJson={store.exportPlanJson}
            onImportJson={store.importPlanJson}
            onSignIn={signIn}
          />
        )}
        {page === "account" && (
          <AccountView
            currentUser={store.currentUser}
            autoSave={store.autoSave}
            onAutoSaveChange={store.setAutoSave}
            onSignIn={signIn}
            onSignOut={() => signOut()}
            place={store.place}
            onErase={store.currentUser || store.stage !== "ready" ? null : () => setErasing(true)}
            onOpenPlans={() => go("plans")}
          />
        )}
        {page === "more" && (
          <MoreView onGo={go} onWelcome={() => open("welcome")} signedIn={store.currentUser !== null} onSignIn={signIn} onSignOut={() => signOut()} />
        )}
      </WorkbenchShell>

      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onClose={() => setPaletteOpen(false)}
      />

      {toastList}
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <WorkbenchApp />
    </ThemeProvider>
  );
}
