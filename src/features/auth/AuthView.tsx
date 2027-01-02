import { useEffect, useState, type ReactNode } from "react";
import { readServerInfo, requestPasswordReset } from "../../lib/pb";
import { Button, Field, Page } from "../../ui/components";
import type { EntryId } from "../pages";
import { EntryFrame } from "../start/EntryFrame";
import { explainAuthError, type AuthMode } from "./authErrors";

export interface AuthViewProps {
  mode: AuthMode;
  /** A plan is waiting in this browser and will be saved with the new account. */
  hasPlan: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string) => Promise<void>;
  onOpen: (entry: EntryId) => void;
  /** Leaves the page without signing in. */
  onHome: () => void;
  onLeave: () => void;
}

const TITLES: Record<AuthMode, string> = { "sign-in": "Welcome back", "sign-up": "Create your account", forgot: "Reset your password" };

function AdminHelp() {
  return (
    <div className="pmw-callout">
      <div className="pmw-explain">
        <h2 className="pmw-h2">If that's you</h2>
        <ol className="pmw-steps">
          <li>Open this address with <strong>/_/</strong> on the end and sign in as the admin.</li>
          <li>Choose <strong>users</strong>, then your email.</li>
          <li>Turn on <strong>Change password</strong>, type a new one and save.</li>
        </ol>
        <p className="pmw-small">Your plans stay as they are. A new password doesn't touch them.</p>
      </div>
    </div>
  );
}

export function AuthView({ mode, hasPlan, onSignIn, onSignUp, onOpen, onHome, onLeave }: AuthViewProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mailSent, setMailSent] = useState(false);
  const [hasMail, setHasMail] = useState<boolean | null>(null);

  useEffect(() => {
    if (mode !== "forgot") return;
    let active = true;
    void readServerInfo().then((info) => { if (active) setHasMail(info?.mail ?? false); });
    return () => { active = false; };
  }, [mode]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === "sign-up" && password.length < 8) {
      setError("Pick a password with 8 characters or more.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (mode === "sign-in") await onSignIn(email.trim(), password);
      else if (mode === "sign-up") await onSignUp(email.trim(), password);
      else {
        await requestPasswordReset(email.trim());
        setMailSent(true);
      }
    } catch (failure: unknown) {
      setError(explainAuthError(failure, mode));
    } finally {
      setBusy(false);
    }
  };

  const link = (entry: EntryId, label: string) => (
    <button type="button" className="pmw-link" onClick={() => onOpen(entry)}>{label}</button>
  );

  let body: ReactNode;
  if (mode === "forgot" && hasMail === null) {
    body = <p className="pmw-lead" role="status">Checking what this server can do</p>;
  } else if (mode === "forgot" && !hasMail) {
    body = <><AdminHelp />{link("sign-in", "Back to sign in")}</>;
  } else if (mailSent) {
    body = (
      <>
        <p role="status">If {email} has an account here, a link is on its way. Nothing arrived? Look in spam first.</p>
        {link("sign-in", "Back to sign in")}
      </>
    );
  } else {
    body = (
      <form className="pmw-form-stack" onSubmit={submit}>
        <Field label="Email">
          <input
            className="pmw-input" type="email" required autoFocus autoComplete={mode === "sign-up" ? "email" : "username"}
            value={email} onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        {mode !== "forgot" && (
          <Field
            label="Password"
            htmlFor="password"
            hint={mode === "sign-up" ? "8 characters or more. A few words you'll remember work well." : undefined}
          >
            <span className="pmw-affix">
              <input
                id="password" className="pmw-input" type={shown ? "text" : "password"} required
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                value={password} onChange={(event) => setPassword(event.target.value)}
              />
              <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? "Hide the password" : "Show the password"}>
                {shown ? "Hide" : "Show"}
              </button>
            </span>
          </Field>
        )}
        {error && <div className="pmw-alert pmw-alert-danger" role="alert">{error}</div>}
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? "One moment" : mode === "sign-in" ? "Sign in" : mode === "sign-up" ? (hasPlan ? "Create the account and save my plan" : "Create the account") : "Email me a link"}
        </Button>
        <div className="pmw-entry-links">
          {mode === "sign-in" && <>{link("forgot", "Forgot your password?")}{link("sign-up", "Create an account")}</>}
          {mode === "sign-up" && link("sign-in", "I already have an account")}
          {mode === "forgot" && link("sign-in", "Back to sign in")}
        </div>
      </form>
    );
  }

  const lead = mode === "sign-up"
    ? `${hasPlan ? "Your plan comes with you, so there's nothing to type again. " : ""}The account lives on this server. The people who made the app never see your email or your numbers.`
    : mode === "sign-in"
      ? "Pick up where you left off."
      : hasMail === false
        ? "This server isn't set up to send email. The person who runs it can set a new password for you in about a minute."
        : "We'll email you a link that works once.";

  return (
    <EntryFrame onHome={onHome} action={{ label: hasPlan ? "Back to my plan" : "Use it without an account", run: onLeave }}>
      <div className="pmw-entry-form">
        <Page title={mode === "forgot" && hasMail === false ? "Ask whoever runs this server" : TITLES[mode]} lead={lead}>{body}</Page>
      </div>
    </EntryFrame>
  );
}
