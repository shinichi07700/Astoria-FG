import { useCallback, useEffect, useState } from "react";
import { Btn, Card, DataTable, PageHead, Select, Tag, TextInput, useToast } from "../../ui/primitives";
import { listProfiles, upsertProfile, type ProfileRow } from "../../lib/auth";
import { ROLES } from "../../lib/rbac";
import { useSession, useSessionOps } from "../auth/SessionProvider";
import { useStore } from "../../store/StoreProvider";
import { demoteBlocked } from "./rules";

interface Draft { name: string; emp: string; role: string }

function when(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const ROLE_OPTIONS = ROLES.map((r) => [r, r] as [string, string]);

export function UsersPage() {
  const session = useSession();
  const ops = useSessionOps();
  const store = useStore();
  const toast = useToast();
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await listProfiles();
      setRows(list);
      const next: Record<string, Draft> = {};
      for (const r of list) next[r.id] = { name: r.full_name || "", emp: r.emp_id || "", role: r.role || "PPIC" };
      setDrafts(next);
    } catch (err) {
      setError("Could not read staff accounts: " + (err instanceof Error ? err.message : String(err))
        + " - run supabase/schema.sql and migration 008 for this project if it is new.");
    } finally {
      setLoading(false);
    }
  }, []);

  // oxlint-disable-next-line react/set-state-in-effect -- roster arrives from Supabase, not the store
  useEffect(() => { void load(); }, [load]);

  if (session.state !== "signedIn") return null;
  if (session.role !== "Admin") {
    return (
      <>
        <PageHead title="Master User" sub="This page is only available to the Admin role." />
        <Card title="Restricted"><p className="muted">Ask an Admin to change your role or staff details.</p></Card>
      </>
    );
  }

  const me = session.user;
  const adminCount = rows.filter((r) => r.role === "Admin").length;

  function draftOf(row: ProfileRow): Draft {
    return drafts[row.id] ?? { name: row.full_name || "", emp: row.emp_id || "", role: row.role || "PPIC" };
  }
  function patchDraft(id: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { name: "", emp: "", role: "PPIC" }), ...patch } }));
  }

  async function commit(row: ProfileRow) {
    const d = draftOf(row);
    const name = d.name.trim();
    const emp = d.emp.trim();
    const role = d.role;
    if (!name) return toast("Name cannot be empty", "err");
    if (!role) return toast("Pick a role", "err");
    if (demoteBlocked(rows, row.id, role)) {
      return toast("This is the only Admin account - promote another person to Admin first", "err");
    }
    if (name === (row.full_name || "") && role === row.role && emp === (row.emp_id || "")) {
      return toast("Nothing changed for " + (row.email || row.id), "");
    }
    setSaving(row.id);
    try {
      await upsertProfile({ id: row.id, full_name: name, role, email: row.email, emp_id: emp });
      const isMe = row.id === me.id;
      const empNote = emp === (row.emp_id || "") ? "" : `, emp ${row.emp_id || "-"} -> ${emp || "-"}`;
      store.audit("UPDATE", "Master User",
        `${row.email || row.id}: ${row.full_name || "-"} (${row.role || "-"})${empNote} -> ${name} (${role})`);
      if (isMe) store.setUser({ name, email: row.email || me.email, role });
      store.save();
      if (isMe) await ops.reload();
      toast("Saved " + (row.email || name), "ok");
      await load();
    } catch (err) {
      toast("Save failed: " + (err instanceof Error ? err.message : String(err)), "err");
    } finally {
      setSaving("");
    }
  }

  return (
    <>
      <PageHead
        title="Master User"
        sub={"Every signed-in staff account, with the role that decides what they can edit. "
          + "Changes are written to Supabase immediately and apply to that person on their next sync."}
        actions={<Btn onClick={() => void load()}>Reload roster</Btn>}
      />
      <Card title="What this page can and cannot do">
        <dl className="kv">
          <dt>Rename / re-role</dt><dd>Yes - saved to profiles, audited below.</dd>
          <dt>Create an account</dt><dd>No - run supabase\create-user.ps1, or Authentication &gt; Add user in the Dashboard.</dd>
          <dt>Reset someone&apos;s password</dt><dd>No - each person changes their own (name chip, or &apos;Forgot your password?&apos; on the sign-in screen).</dd>
          <dt>Revoke access</dt><dd>Not from a browser - delete the account in the Dashboard. Deleting only the profile row does NOT sign anyone out.</dd>
        </dl>
      </Card>
      <Card title="Staff accounts" hint="Read from profiles; empty means the account exists but has never signed in." tight>
        {loading && <p className="muted">Loading staff accounts...</p>}
        {error && <p className="login__error">{error}</p>}
        {!loading && !error && (
          <DataTable
            rows={rows}
            emptyText={"No profiles rows yet. The first one appears after an account signs in once - "
              + "or run supabase\\create-user.ps1 to create accounts with their roles."}
            getKey={(r) => r.id}
            cols={[
              { label: "Email", cls: "mono", render: (r) => r.email || "(no email on profile)" },
              {
                label: "Name", render: (r) => (
                  <TextInput value={draftOf(r).name} placeholder="Full name"
                    onChange={(e) => patchDraft(r.id, { name: e.target.value })} />
                ),
              },
              {
                label: "Emp ID", cls: "mono", render: (r) => (
                  <TextInput value={draftOf(r).emp} placeholder="Staff no."
                    onChange={(e) => patchDraft(r.id, { emp: e.target.value })} />
                ),
              },
              {
                label: "Role", render: (r) => (
                  <Select options={ROLE_OPTIONS} value={draftOf(r).role}
                    onChange={(v) => patchDraft(r.id, { role: v })} />
                ),
              },
              { label: "Last change", cls: "mono", render: (r) => when(r.updated_at) },
              {
                label: "Save", render: (r) => (
                  <div className="btn-row">
                    {r.id === me.id && <Tag>you</Tag>}
                    {adminCount === 1 && r.role === "Admin" && <Tag>last Admin</Tag>}
                    {r.pw_temp && <Tag>temp password</Tag>}
                    <Btn variant="primary" disabled={saving === r.id} onClick={() => void commit(r)}>
                      {saving === r.id ? "Saving..." : "Save"}
                    </Btn>
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
