import { useState, type FormEvent } from "react";
import { routerBasepath, sendResetEmail, signIn } from "../../lib/auth";
import { Logo } from "../../ui/Logo";
import "./login.css";

export function LoginPage(props: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (mode === "forgot") {
        const redirectTo = window.location.origin + routerBasepath(import.meta.env.BASE_URL);
        await sendResetEmail(email, redirectTo);
        setInfo(`Reset link sent to ${email} — check the inbox.`);
      } else {
        await signIn(email, password);
        props.onSignedIn();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : mode === "forgot" ? "Reset failed" : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <Logo className="login__logo" />
      <h1 className="login__title">Manufacturing Execution Suite</h1>
      {mode === "forgot" && <p className="hint" style={{ margin: 0 }}>Enter your account email and we will send a reset link.</p>}
      <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      {mode === "signin" && (
        <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      )}
      {error && <p role="alert" className="login__error">{error}</p>}
      {info && <p role="status" className="login__info">{info}</p>}
      <button type="submit" disabled={busy}>
        {busy ? "Please wait…" : mode === "forgot" ? "Send reset link" : "Sign in"}
      </button>
      <button type="button" className="login__link" onClick={() => { setMode(mode === "signin" ? "forgot" : "signin"); setError(""); setInfo(""); }}>
        {mode === "signin" ? "Forgot your password?" : "Back to sign in"}
      </button>
    </form>
  );
}
