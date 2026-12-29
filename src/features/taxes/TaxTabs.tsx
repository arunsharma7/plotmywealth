import { Tabs } from "../../ui/components";
import type { PageId } from "../pages";

export type TaxPage = "taxes" | "roth" | "health" | "gains";

export function TaxTabs({ active, onGo }: { active: TaxPage; onGo: (page: PageId) => void }) {
  return (
    <Tabs<TaxPage>
      label="Taxes"
      active={active}
      onSelect={onGo}
      items={[
        { id: "taxes", label: "Overview" },
        { id: "roth", label: "Roth conversions", short: "Roth" },
        { id: "health", label: "Health coverage", short: "Health" },
        { id: "gains", label: "Capital gains", short: "Gains" },
      ]}
    />
  );
}
