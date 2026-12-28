import type { PlanData } from "../types";

export interface AuthUser {
  id: string;
  email: string;
}

export interface StoredPlan {
  id: string;
  name: string;
  plan: PlanData;
  createdAt: string;
  updatedAt: string;
}

export interface StorageAdapter {
  readonly kind: "pocketbase" | "none";
  isAuthenticated(): boolean;
  getUser(): AuthUser | null;
  onAuthChange(cb: (user: AuthUser | null) => void): () => void;
  login(email: string, password: string): Promise<AuthUser>;
  signup(email: string, password: string, passwordConfirm: string): Promise<AuthUser>;
  logout(): void;
  listPlans(): Promise<StoredPlan[]>;
  /** `closing` lets the request finish after the page has gone. */
  savePlan(plan: PlanData, name: string, planId?: string, closing?: boolean): Promise<StoredPlan>;
  deletePlan(planId: string): Promise<boolean>;
}

export function isAbortError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "isAbort" in error
    && Boolean((error as { isAbort?: unknown }).isAbort);
}

export function isUnauthorizedError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "status" in error
    && (error as { status?: unknown }).status === 401;
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const obj = error as { message?: unknown; data?: unknown };
    const topMessage = typeof obj.message === "string" && obj.message.length > 0
      ? obj.message
      : "";

    // Extract nested PocketBase field validation errors (e.g. error.data.data.password.message)
    const nestedDetails: string[] = [];
    if (typeof obj.data === "object" && obj.data !== null) {
      const dataObj = (obj.data as { data?: unknown }).data;
      if (typeof dataObj === "object" && dataObj !== null) {
        for (const [field, detail] of Object.entries(dataObj as Record<string, unknown>)) {
          if (typeof detail === "object" && detail !== null && "message" in detail) {
            const fieldMsg = (detail as { message?: unknown }).message;
            if (typeof fieldMsg === "string" && fieldMsg.length > 0) {
              nestedDetails.push(`${field}: ${fieldMsg}`);
            }
          }
        }
      }
    }

    if (nestedDetails.length > 0) {
      return topMessage
        ? `${topMessage} (${nestedDetails.join(" ")})`
        : nestedDetails.join(" ");
    }
    if (topMessage) return topMessage;
  }
  if (typeof error === "string" && error.length > 0) return error;
  return fallback;
}
