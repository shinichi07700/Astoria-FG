import { useState, type FormEvent } from "react";
import { Field, TextInput, useToast } from "../../ui/primitives";
import { changePassword, setNewPassword } from "../../lib/auth";
import { validatePasswordChange } from "../../lib/passwordRules";
import { useSession } from "./SessionProvider";

export function PasswordPanel(props: {
  recovery?: boolean;
  submitLabel?: string;
  onSuccess(): void | Promise<void>;
}) {
  const session = useSession();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = validatePasswordChange({ current, next, repeat, recovery: props.recovery });
    if (invalid) { setError(invalid); return; }
    if (session.state !== "signedIn") return;
    setBusy(true);
    setError("");
    try {
      if (props.recovery) await setNewPassword(next);
      else await changePassword(session.user.email, current, next);
      setCurrent(""); setNext(""); setRepeat("");
      await props.onSuccess();
      toast("Password updated", "ok");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password could not be updated");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="password-panel" onSubmit={submit}>
      {!props.recovery && (
        <Field label="Current password">
          <TextInput type="password" value={current} autoComplete="current-password"
            onChange={(e) => setCurrent(e.target.value)} />
        </Field>
      )}
      <Field label="New password" hint="At least 8 characters.">
        <TextInput type="password" value={next} autoComplete="new-password"
          onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="Repeat new password">
        <TextInput type="password" value={repeat} autoComplete="new-password"
          onChange={(e) => setRepeat(e.target.value)} />
      </Field>
      {error && <p role="alert" className="login__error">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Saving…" : (props.submitLabel ?? "Change password")}
        </button>
      </div>
    </form>
  );
}
