import { upsertProfile } from "../../lib/auth";
import { Logo } from "../../ui/Logo";
import { useSession, useSessionOps } from "./SessionProvider";
import { PasswordPanel } from "./PasswordPanel";

export function ForcePasswordPage() {
  const session = useSession();
  const ops = useSessionOps();
  if (session.state !== "signedIn") return null;

  async function done() {
    if (session.state === "signedIn" && session.pwTemp) {
      await upsertProfile({ id: session.user.id, pw_temp: false }).catch(() => undefined);
    }
    ops.clearRecovery();
    await ops.reload();
  }

  return (
    <main className="force-pass">
      <Logo className="force-pass__logo" />
      <section className="card">
        <div className="card-head"><h3>{ops.recovery ? "Reset your password" : "Set a new password"}</h3></div>
        <div className="card-body">
          <p className="hint" style={{ marginTop: 0 }}>
            {ops.recovery
              ? "Choose a new password for " + session.user.email + " to continue."
              : "Your account was created with a temporary password. Choose a new password to continue."}
          </p>
          <PasswordPanel
            recovery={ops.recovery}
            submitLabel="Set password"
            onSuccess={done}
          />
        </div>
      </section>
    </main>
  );
}
