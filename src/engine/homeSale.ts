import type { Liability, PlanData, RealAsset } from "../types";
import type { FilingStatus } from "./rules";

/**
 * Gain on a main home that isn't taxed, for owners who lived there two of the last five years:
 * https://www.irs.gov/newsroom/important-tax-reminders-for-people-selling-a-home (read 2026-12-25).
 * Fixed in law, so it doesn't rise with inflation.
 */
export const HOME_GAIN_EXCLUSION: Record<FilingStatus, number> = { single: 250_000, marriedFilingJointly: 500_000 };

/**
 * Loans that end when the asset is sold: the ones linked to it, or a mortgage when there is only one house it can be on.
 * The loan is there today, so a house that is bought later doesn't count while one is owned now.
 */
export function loansOn(asset: RealAsset, plan: Pick<PlanData, "realAssets" | "liabilities"> & { settings: Pick<PlanData["settings"], "currentYear"> }): Liability[] {
  const houses = plan.realAssets.filter((item) => item.assetType === "house");
  const owned = houses.filter((item) => item.purchaseYear <= plan.settings.currentYear);
  const candidates = owned.length > 0 ? owned : houses;
  const onlyHouse = candidates.length === 1 && candidates[0].id === asset.id;
  return plan.liabilities.filter((loan) =>
    loan.linkedAssetId ? loan.linkedAssetId === asset.id : onlyHouse && loan.liabilityType === "mortgage");
}

export interface Sale {
  /** What is left after costs. The loans still have to be paid from it. */
  price: number;
  taxableGain: number;
}

export function saleOf(asset: RealAsset, value: number, status: FilingStatus, costBasis?: number): Sale {
  const price = value * (1 - (asset.saleCostPercent ?? 0) / 100);
  const gain = price - (costBasis ?? (asset.purchasePrice || asset.currentValue));
  // A loss on a home or a car can't be deducted, and neither can a plan count on one elsewhere.
  const free = asset.assetType === "house" ? HOME_GAIN_EXCLUSION[status] : 0;
  return { price, taxableGain: Math.max(0, gain - free) };
}
