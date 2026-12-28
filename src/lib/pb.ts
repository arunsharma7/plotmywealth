import PocketBase from 'pocketbase';
import type { PlanData } from '../types';

// The PocketBase URL is runtime-configurable via the Vite environment variable VITE_POCKETBASE_URL.
// When unset, it defaults to window.location.origin so the SDK never appends window.location.pathname:
// in production PocketBase serves both the app and /api, and in dev Vite proxies /api to VITE_POCKETBASE_URL.
const pbUrl = import.meta.env.VITE_POCKETBASE_URL
  || (typeof window !== 'undefined' ? window.location.origin : '/');

export const pb = new PocketBase(pbUrl);

// Immediately drop expired persisted tokens so PocketBase never rejects public requests with 401.
if (pb.authStore.token && !pb.authStore.isValid) {
  pb.authStore.clear();
}

/**
 * Checks whether the configured PocketBase backend is reachable.
 * Uses fetch directly without an Authorization header so a stale JWT never triggers a false offline state.
 */
export async function checkPocketBaseHealth(): Promise<boolean> {
  try {
    const response = await fetch(pb.buildURL('/api/health'), { method: 'GET' });
    return response.ok;
  } catch {
    return false;
  }
}

/** What this server can do. Null when it can't be reached or is older than this page. */
export async function readServerInfo(): Promise<{ mail: boolean } | null> {
  try {
    const response = await fetch(pb.buildURL('/api/plotmywealth/server'));
    return response.ok ? await response.json() as { mail: boolean } : null;
  } catch {
    return null;
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  await pb.collection('users').requestPasswordReset(email);
}

export interface SavedPlan {
  id: string;
  name: string;
  settings: PlanData['settings'];
  accounts: PlanData['accounts'];
  income: PlanData['income'];
  expenses: PlanData['expenses'];
  liabilities: PlanData['liabilities'];
  realAssets: PlanData['realAssets'];
  cashFlowPriorities: PlanData['cashFlowPriorities'];
  /** Null for a plan that never had any. */
  versions?: PlanData['versions'] | null;
  updated: string;
  created: string;
}

/**
 * Fetch all plans saved in PocketBase for the currently authenticated user.
 */
export async function getSavedPlans(): Promise<SavedPlan[]> {
  if (!pb.authStore.isValid) return [];
  try {
    const records = await pb.collection('plans').getFullList<SavedPlan>({
      sort: '-updated',
    });
    return records;
  } catch (error: unknown) {
    if (isAbortError(error)) throw error;
    console.error('Failed to fetch plans from PocketBase:', error);
    throw error;
  }
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'isAbort' in error
    && Boolean((error as { isAbort?: unknown }).isAbort);
}

/**
 * Save a plan to PocketBase. 
 * If planId is provided, it updates the existing plan. 
 * Otherwise, it creates a new plan record.
 */
export async function savePlanToDb(
  planData: PlanData,
  name: string,
  planId?: string,
  closing = false,
): Promise<SavedPlan> {
  if (!pb.authStore.isValid || !pb.authStore.model) {
    throw new Error('User must be logged in to save plans to PocketBase');
  }

  const payload = {
    name,
    settings: planData.settings,
    accounts: planData.accounts,
    income: planData.income,
    expenses: planData.expenses,
    liabilities: planData.liabilities,
    realAssets: planData.realAssets,
    cashFlowPriorities: planData.cashFlowPriorities,
    versions: planData.versions ?? null,
    user: pb.authStore.model.id,
  };

  try {
    if (planId) {
      return await pb.collection('plans').update<SavedPlan>(planId, payload, closing ? { keepalive: true, requestKey: null } : {});
    } else {
      return await pb.collection('plans').create<SavedPlan>(payload);
    }
  } catch (error) {
    console.error('Failed to save plan to PocketBase:', error);
    throw error;
  }
}

/**
 * Delete a plan from PocketBase.
 */
export async function deletePlanFromDb(planId: string): Promise<boolean> {
  if (!pb.authStore.isValid) return false;
  try {
    await pb.collection('plans').delete(planId);
    return true;
  } catch (error) {
    console.error('Failed to delete plan from PocketBase:', error);
    throw error;
  }
}
