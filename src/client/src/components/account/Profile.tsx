import { useAccountStore, type User } from "../../hooks/useAccountStore";
import { useHasUnsavedChanges, useWorldStore } from "../../hooks/useWorldStore";
import AccountForm, { Field, NewPassword } from "./AccountForm";

export default function Profile({ user, onClose }: { user: User; onClose: () => void }) {
  const send = useAccountStore((s) => s.send);
  const continueAsGuest = useAccountStore((s) => s.continueAsGuest);
  const stored = useWorldStore((s) => s.stored);
  const leaveAccount = useWorldStore((s) => s.leaveAccount);
  const unsaved = useHasUnsavedChanges();

  const signOut = async () => {
    if (
      stored === "account" &&
      unsaved &&
      !window.confirm("Sign out and discard the unsaved changes to this world?")
    ) {
      return;
    }
    await send("POST", "/logout");
    leaveAccount(false);
    onClose();
  };

  const currentPassword = (
    <Field
      label="Current password"
      name="password"
      type="password"
      autoComplete="current-password"
    />
  );

  return (
    <div className="profile">
      <p className="hint">
        Signed in as {user.email}. Member since{" "}
        {new Date(user.createdAt).toLocaleDateString(undefined, { dateStyle: "long" })}.
      </p>
      <AccountForm
        submit="Save name"
        done="Name saved."
        onSubmit={(values) => send("PATCH", "/profile", values)}
      >
        <Field
          label="Display name"
          name="displayName"
          autoComplete="nickname"
          defaultValue={user.displayName}
          maxLength={60}
        />
      </AccountForm>
      <AccountForm submit="Sign out" onSubmit={signOut} />

      <details>
        <summary>Change email</summary>
        <AccountForm
          submit="Save email"
          done="Email saved."
          onSubmit={(values) => send("POST", "/profile/email", values)}
        >
          <Field label="New email" name="email" type="email" autoComplete="email" />
          {currentPassword}
        </AccountForm>
      </details>
      <details>
        <summary>Change password</summary>
        <AccountForm
          submit="Save password"
          done="Password saved. Other devices are signed out."
          onSubmit={(values) => send("POST", "/profile/password", values)}
        >
          {currentPassword}
          <NewPassword name="newPassword" label="New password" />
        </AccountForm>
      </details>
      <details>
        <summary>Sign out other devices</summary>
        <AccountForm
          submit="Sign out other devices"
          done="Other devices are signed out."
          onSubmit={() => send("POST", "/logout-others")}
        >
          <p className="hint">Use this if you left yourself signed in somewhere.</p>
        </AccountForm>
      </details>
      <details>
        <summary>Delete account</summary>
        <AccountForm
          submit="Delete account"
          onSubmit={async (values) => {
            if (!window.confirm("Delete your account and every world saved in it?")) return;
            await send("POST", "/profile/delete", values);
            leaveAccount(true);
            continueAsGuest(); // the open world stays, so it can still be exported
            onClose();
          }}
        >
          <p className="hint">
            This deletes your account and every world saved in it, for good. Export any you want
            to keep first.
          </p>
          {currentPassword}
        </AccountForm>
      </details>
    </div>
  );
}
