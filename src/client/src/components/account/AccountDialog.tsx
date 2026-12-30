import { useState } from "react";
import { useAccountStore } from "../../hooks/useAccountStore";
import Dialog from "../layout/Dialog";
import AccountForm, { Field, NewPassword } from "./AccountForm";
import Profile from "./Profile";

type Page = "sign-in" | "sign-up" | "forgot" | "reset";

const TITLES: Record<Page, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create an account",
  forgot: "Reset your password",
  reset: "Choose a new password",
};

export default function AccountDialog({ onClose }: { onClose: () => void }) {
  const { user, expired, passwordReset, resetToken, send } = useAccountStore();
  const [page, setPage] = useState<Page>(resetToken ? "reset" : "sign-in");

  if (user && page !== "reset") {
    return (
      <Dialog title="Your profile" onClose={onClose}>
        <Profile user={user} onClose={onClose} />
      </Dialog>
    );
  }

  const go = (to: Page, label: string) => (
    <button type="button" className="btn" onClick={() => setPage(to)}>
      {label}
    </button>
  );
  const email = <Field label="Email" name="email" type="email" autoComplete="username" />;

  return (
    <Dialog title={TITLES[page]} onClose={onClose}>
      {page === "sign-in" && (
        <>
          {expired ? (
            <p role="alert">
              You've been signed out. Sign in again to continue. The world you have open is still
              here, with any unsaved changes.
            </p>
          ) : (
            <p className="hint">
              With an account, your worlds are saved online and you can open them on any device.
            </p>
          )}
          <AccountForm
            key={page}
            submit="Sign in"
            onSubmit={(values) => send("POST", "/login", values).then(onClose)}
          >
            {email}
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
            />
          </AccountForm>
          <div className="row account-links">
            {go("sign-up", "Create an account")}
            {passwordReset && go("forgot", "Forgot password")}
          </div>
        </>
      )}
      {page === "sign-up" && (
        <>
          <AccountForm
            key={page}
            submit="Create account"
            onSubmit={(values) => send("POST", "/signup", values).then(onClose)}
          >
            <Field label="Display name" name="displayName" autoComplete="nickname" maxLength={60} />
            {email}
            <NewPassword />
          </AccountForm>
          <div className="row account-links">{go("sign-in", "I have an account")}</div>
        </>
      )}
      {page === "forgot" && (
        <>
          <AccountForm
            key={page}
            submit="Email me a link"
            done="If that email has an account, a link is on its way. It works for one hour."
            onSubmit={(values) => send("POST", "/password-reset", values)}
          >
            {email}
          </AccountForm>
          <div className="row account-links">{go("sign-in", "Back to sign in")}</div>
        </>
      )}
      {page === "reset" && (
        <AccountForm
          key={page}
          submit="Save password"
          onSubmit={({ password }) =>
            send("POST", "/password-reset/confirm", { token: resetToken, password }).then(onClose)
          }
        >
          <p className="hint">This signs you in here and signs you out everywhere else.</p>
          <NewPassword label="New password" />
        </AccountForm>
      )}
    </Dialog>
  );
}
