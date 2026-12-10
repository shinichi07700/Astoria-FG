import { useState } from "react";
import { Modal, useConfirm, useToast } from "../../ui/primitives";
import { signOut } from "../../lib/auth";
import { useOptionalDb } from "../../store/StoreProvider";
import { useSession } from "./SessionProvider";
import { PasswordPanel } from "./PasswordPanel";

export function AccountModal({ onClose }: { onClose(): void }) {
  const session = useSession();
  const db = useOptionalDb();
  const toast = useToast();
  if (session.state !== "signedIn") return null;
  const name = db?.meta.user.name || session.user.email;
  return (
    <Modal
      title="My account"
      onClose={onClose}
      actions={[{
        label: "Sign out",
        cls: "danger",
        onClick: () => { toast("Signing out…"); void signOut(); },
      }]}
    >
      <dl className="kv">
        <dt>Name</dt><dd>{name}</dd>
        <dt>Email</dt><dd>{session.user.email || "-"}</dd>
        <dt>Role</dt><dd>{session.role}</dd>
        <dt>Temp password</dt><dd>{session.pwTemp ? "Yes - change it now" : "No"}</dd>
      </dl>
      <PasswordPanel onSuccess={onClose} />
    </Modal>
  );
}

export function AccountChip() {
  const session = useSession();
  const db = useOptionalDb();
  const [open, setOpen] = useState(false);
  if (session.state !== "signedIn") return null;
  const name = db?.meta.user.name || session.user.email || "Account";
  return (
    <>
      <button type="button" className="account-chip" onClick={() => setOpen(true)}>
        <b>{name}</b> · {session.role}
      </button>
      {open && <AccountModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function SignOutButton() {
  const session = useSession();
  const confirm = useConfirm();
  const toast = useToast();
  if (session.state !== "signedIn") return null;
  return (
    <button
      type="button"
      className="signout-btn"
      onClick={() => confirm(
        "Sign out of the cloud account? Queued local changes stay on this device.",
        () => { toast("Signing out…"); void signOut(); },
        "Sign out",
      )}
    >
      Sign out
    </button>
  );
}
