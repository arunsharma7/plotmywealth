import type { StorageAdapter } from "./adapter";

/** Stands in for `lib/pb.ts` and `pocketbase.ts` in the public build. Nobody is ever signed in, and nothing is sent. */
const none = async (): Promise<never> => {
  throw new Error("This version has no accounts.");
};

export const createPocketBaseAdapter = (): StorageAdapter => ({
  kind: "none",
  isAuthenticated: () => false,
  getUser: () => null,
  onAuthChange: () => () => undefined,
  login: none,
  signup: none,
  logout: () => undefined,
  listPlans: async () => [],
  savePlan: none,
  deletePlan: none,
});

export const pocketbaseAdapter: StorageAdapter = createPocketBaseAdapter();
export const readServerInfo = async (): Promise<null> => null;
export const requestPasswordReset = none;
