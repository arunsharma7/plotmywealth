import { useMemo, useState } from "react";
import { applyChanges, runProjection, snapshotsToday, type SimulationResult } from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import { downloadText, sanitizeFileName } from "../../storage";
import type { PlanData, YearlySnapshot } from "../../types";
import { Button, Lines, Page, Section, Switch } from "../../ui/components";
import { yearsAsCsv } from "../cashflow/money";
import type { Contender } from "../compare/rows";
import { PlanReport, type ReportPart } from "./PlanReport";

export interface ReportsViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  onExportJson: () => void;
}

/** As many as fit next to each other on paper, the plan included. */
const MAX_VERSIONS = 3;

export function ReportsView({ plan, snapshots, simulation, onExportJson }: ReportsViewProps) {
  const [left, setLeft] = useState<ReadonlySet<ReportPart>>(new Set());
  const [named, setNamed] = useState(false);
  const versions = useMemo(() => (plan.versions ?? []).slice(-MAX_VERSIONS), [plan.versions]);
  const others = useMemo(() => versions.map((item) => ({ ...item, plan: applyChanges(plan, item.changes) })), [plan, versions]);
  const otherPlans = useMemo(() => others.map((item) => item.plan), [others]);
  const { results } = useSimulations(otherPlans, { base: simulation });
  const contenders: Contender[] = useMemo(() => [
    { id: "plan", name: "The plan", plan, snapshots, simulated: simulation },
    ...others.map((item, index) => ({
      id: item.id, name: item.name, plan: item.plan, simulated: results[index],
      snapshots: snapshotsToday(runProjection(item.plan), item.plan.settings),
    })),
  ], [others, plan, results, simulation, snapshots]);

  const parts = new Set((["years", "taxes", "versions", "assumptions"] as const).filter((part) => !left.has(part)));
  const part = (id: ReportPart, label: string, description: string) => (
    <Switch
      label={label} description={description} checked={!left.has(id)}
      onChange={(on) => setLeft((current) => new Set(on ? [...current].filter((item) => item !== id) : [...current, id]))}
    />
  );
  const madeOn = new Date().toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });

  return (
    <Page
      title="Take your plan with you"
      lead="A PDF to read or hand to an adviser, a table to check the sums, or a full copy that you can load back in."
    >
      <div className="pmw-report-layout">
        <div className="pmw-report-choices">
          <Section title="Summary as a PDF">
            <div>
              {part("years", "Every year in a table", "Income, spending, tax and savings")}
              {part("taxes", "Tax and accounts", "What tax does over time, and each account at the start and the end")}
              {versions.length > 0 && part("versions", "Your versions", `The last ${versions.length === 1 ? "one" : versions.length} next to the plan`)}
              {part("assumptions", "Assumptions and sources", "Worth keeping, so that others can check it")}
              <Switch label="Names" description="Shows the names of the plan, accounts, versions, homes and countries. Off is better for sharing" checked={named} onChange={setNamed} />
            </div>
            <div className="pmw-actions"><Button variant="primary" onClick={() => window.print()}>Print or save as PDF</Button></div>
            <p className="pmw-small">
              This opens your own device's print window, where you can pick “Save as PDF”. On an iPhone, tap the share button there. If nothing opens, use the app in Safari instead of from the home screen.
            </p>
          </Section>
          <Section title="Files">
            <Lines items={[
              {
                id: "csv", title: "Every year as a table", meta: "CSV, for any spreadsheet",
                onClick: () => downloadText(yearsAsCsv(snapshots), `${sanitizeFileName(plan.settings.name)}-years.csv`, "text/csv"),
              },
              { id: "json", title: "A full copy of this plan", meta: "A file to keep, or to load under Your plans. It holds every name and amount", onClick: onExportJson },
            ]} />
          </Section>
        </div>
        <div className="pmw-report-preview">
          <PlanReport plan={plan} snapshots={snapshots} simulation={simulation} contenders={contenders} parts={parts} named={named} madeOn={madeOn} />
          <p className="pmw-small pmw-report-more">This is the first page. The PDF has the parts you picked too.</p>
        </div>
      </div>
    </Page>
  );
}
