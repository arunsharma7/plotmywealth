import {
  deletePlanFromDb,
  getSavedPlans,
  pb,
  savePlanToDb,
  type SavedPlan,
} from "../lib/pb";
import type { PlanData } from "../types";
import type { AuthUser, StorageAdapter, StoredPlan } from "./adapter";

function toAuthUser(model: { id?: unknown; email?: unknown } | null): AuthUser | null {
  if (!model || typeof model.id !== "string" || model.id.length === 0) return null;
  return {
    id: model.id,
    email: typeof model.email === "string" ? model.email : "",
  };
}

export function toStoredPlan(record: SavedPlan): StoredPlan {
  return {
    id: record.id,
    name: record.name,
    plan: {
      settings: record.settings,
      accounts: record.accounts,
      income: record.income,
      expenses: record.expenses,
      liabilities: record.liabilities,
      realAssets: record.realAssets,
      cashFlowPriorities: record.cashFlowPriorities,
      ...(Array.isArray(record.versions) ? { versions: record.versions } : {}),
    },
    createdAt: record.created,
    updatedAt: record.updated,
  };
}

export function createPocketBaseAdapter(): StorageAdapter {
  return {
    kind: "pocketbase",

    isAuthenticated(): boolean {
      return pb.authStore.isValid;
    },

    getUser(): AuthUser | null {
      if (!pb.authStore.isValid) return null;
      return toAuthUser(pb.authStore.model);
    },

    onAuthChange(cb: (user: AuthUser | null) => void): () => void {
      return pb.authStore.onChange((_token, model) => {
        cb(pb.authStore.isValid ? toAuthUser(model) : null);
      });
    },

    async login(email: string, password: string): Promise<AuthUser> {
      // Clear any expired/revoked token so PocketBase doesn't reject the login attempt with 401.
      pb.authStore.clear();
      const auth = await pb.collection("users").authWithPassword(email, password);
      const user = toAuthUser(auth.record);
      if (!user) throw new Error("PocketBase returned an invalid user record");
      return user;
    },

    async signup(email: string, password: string, passwordConfirm: string): Promise<AuthUser> {
      if (password !== passwordConfirm) {
        throw new Error("Passwords do not match");
      }
      // Clear any expired/revoked token so PocketBase doesn't reject account creation with 401.
      pb.authStore.clear();
      await pb.collection("users").create({ email, password, passwordConfirm });
      const auth = await pb.collection("users").authWithPassword(email, password);
      const user = toAuthUser(auth.record);
      if (!user) throw new Error("PocketBase returned an invalid user record");
      return user;
    },

    logout(): void {
      pb.authStore.clear();
    },

    async listPlans(): Promise<StoredPlan[]> {
      const records = await getSavedPlans();
      return records.map(toStoredPlan);
    },

    async savePlan(plan: PlanData, name: string, planId?: string, closing = false): Promise<StoredPlan> {
      const record = await savePlanToDb(plan, name, planId, closing);
      return toStoredPlan(record);
    },

    async deletePlan(planId: string): Promise<boolean> {
      return deletePlanFromDb(planId);
    },
  };
}

export const pocketbaseAdapter: StorageAdapter = createPocketBaseAdapter();
