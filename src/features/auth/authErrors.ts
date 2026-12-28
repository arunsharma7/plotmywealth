import { getErrorMessage } from "../../storage";

export type AuthMode = "sign-in" | "sign-up" | "forgot";

/** What went wrong, and what to do about it. `error` is what the server or the network gave. */
export function explainAuthError(error: unknown, mode: AuthMode): string {
  const { status, response } = (typeof error === "object" && error !== null ? error : {}) as {
    status?: number;
    response?: { data?: Record<string, { code?: string }> };
  };
  if (status === 0) return "We can't reach the server. Check that it's running, then try again.";
  if (status === 429) return "That was a lot of tries. Wait a minute, then try again.";
  if (mode === "sign-in" && (status === 400 || status === 401)) {
    return "That email and password don't match. Check both, or reset your password.";
  }
  if (mode === "sign-up") {
    if (status === 403) return "This server isn't taking new accounts. Ask the person who runs it.";
    if (response?.data?.email?.code === "validation_not_unique") return "There's already an account with that email. Sign in instead.";
    if (response?.data?.email) return "That email address doesn't look right.";
    if (response?.data?.password) return "Pick a password with 8 characters or more.";
  }
  return getErrorMessage(error, "Something went wrong. Try again.");
}
