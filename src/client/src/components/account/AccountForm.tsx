import { useState, type ComponentProps, type ReactNode } from "react";

/** A form that shows why it failed, or `done` once it works. */
export default function AccountForm(props: {
  submit: string;
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  done?: string;
  children?: ReactNode;
}) {
  const { submit, onSubmit, done, children } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  return (
    <form
      className="account-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
        setBusy(true);
        setError(null);
        setFinished(false);
        try {
          await onSubmit(values);
          form.querySelectorAll<HTMLInputElement>("[type=password]").forEach((input) => {
            input.value = "";
          });
          setFinished(true);
        } catch (error) {
          setError(error instanceof Error ? error.message : String(error));
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {finished && done && (
        <p role="status" className="hint">
          {done}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={busy}>
        {submit}
      </button>
    </form>
  );
}

export function Field({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="account-field">
      <span>{label}</span>
      <input className="field" required {...input} />
    </label>
  );
}

export function NewPassword({ name = "password", label = "Password" }) {
  return (
    <Field
      label={`${label} (at least 12 characters)`}
      name={name}
      type="password"
      autoComplete="new-password"
      minLength={12}
      maxLength={200}
    />
  );
}
