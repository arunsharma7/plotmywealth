import type { Lever } from "../engine";
import type { ExplainTopic } from "./explain/topics";

export type EditableItemType = "account" | "income" | "expense" | "asset" | "liability" | "flow";

export type ItemPreset =
  | "partTime" | "windfall" | "socialSecurity" | "medicalPhase" | "oneTimeCost"
  | "overseasAsset" | "futurePurchase";

export type InspectorTarget =
  | { kind: "item"; itemType: EditableItemType; itemId: string | null; preset?: ItemPreset }
  | { kind: "year"; year: number }
  | { kind: "explain"; topic: ExplainTopic }
  | { kind: "lever"; lever: Lever }
  | null;

export interface ToastMessage {
  id: string;
  text: string;
  kind: "success" | "error" | "warning";
}
