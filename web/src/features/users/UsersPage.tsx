import { useCallback, useEffect, useMemo, useState } from "react";
import { Btn, Card, DataTable, PageHead, Select, Tag, TextInput, useToast } from "../../ui/primitives";
import { listProfiles, upsertProfile, type ProfileRow } from "../../lib/auth";
import {
  DEFAULT_ROLE_PERMS,
  NON_ADMIN_ROLES,
  PERM_KEYS,
  defaultPermsForRole,
  loadAllPermissions,
  saveRolePermissions,
  saveUserOverrides,
  type NonAdminRole,
  type PermKey,
  type PermLevel,
  type PermMap,
  type RolePermRow,
  type UserPermRow,
} from "../../lib/permissions";
import { ROLES } from "../../lib/rbac";
import { useSession, useSessionOps } from "../auth/SessionProvider";
import { useStore } from "../../store/StoreProvider";
import { MatrixTab, type RoleMatrix } from "./MatrixTab";
import { OverrideDrawer } from "./OverrideDrawer";
import { demoteBlocked, diffMatrix } from "./rules";
import "./access.css";

interface Draft { name: string; emp: string; role: string }
type AccessTab = "matrix" | "staff";

function when(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function buildMatrix(roleRows: readonly RolePermRow[]): RoleMatrix {
  const out = {} as RoleMatrix;
  for (const role of NON_ADMIN_ROLES) {
    out[role] = { ...DEFAULT_ROLE_PERMS[role] };
  }
  for (const r of roleRows) {
    if ((NON_ADMIN_ROLES as readonly string[]).includes(r.role)
      && (PERM_KEYS as readonly string[]).includes(r.perm_key)) {
      const role = r.role as NonAdminRole;
      const key = r.perm_key as PermKey;
      const lvl = r.level === "write" ? "write" : r.level === "view" ? "view" : "none";
      out[role][key] = key === "audit" && lvl === "write" ? "view" : lvl;
    }
  }
  return out;
}

function buildOverridesByUser(
  userRows: readonly UserPermRow[],
): Record<string, Partial<Record<PermKey, PermLevel>>> {
  const out: Record<string, Partial<Record<PermKey, PermLevel>>> = {};
  for (const u of userRows) {
    if (!(PERM_KEYS as readonly string[]).includes(u.perm_key)) continue;
    const key = u.perm_key as PermKey;
    const lvl = u.level === "write" ? "write" : u.level === "view" ? "view" : "none";
    if (!out[u.user_id]) out[u.user_id] = {};
    out[u.user_id][key] = key === "audit" && lvl === "write" ? "view" : lvl;
  }
  return out;
}

function cloneMatrix(m: RoleMatrix): RoleMatrix {
  const out = {} as RoleMatrix;
  for (const role of NON_ADMIN_ROLES) out[role] = { ...m[role] };
  return out;
}

const ROLE_OPTIONS = ROLES.map((r) => [r, r] as [string, string]);

export function UsersPage() {
  const session = useSession();
  const ops = useSessionOps();
  const store = useStore();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<AccessTab>("matrix");
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savedMatrix, setSavedMatrix] = useState<RoleMatrix>(() => buildMatrix([]));
  const [draftMatrix, setDraftMatrix] = useState<RoleMatrix>(() => buildMatrix([]));
  const [overridesByUser, setOverridesByUser] = useState<Record<string, Partial<Record<PermKey, PermLevel>>>>({});
  const [migrated, setMigrated] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingRow, setSavingRow] = useState("");
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [savingDrawer, setSavingDrawer] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [list, permData] = await Promise.all([listProfiles(), loadAllPermissions()]);
      setRows(list);
      const nextDrafts: Record<string, Draft> = {};
      for (const r of list) nextDrafts[r.id] = { name: r.full_name || "", emp: r.emp_id || "", role: r.role || "PPIC" };
      setDrafts(nextDrafts);
      const m = buildMatrix(permData.roleRows);
      setSavedMatrix(m);
      setDraftMatrix(cloneMatrix(m));
      setOverridesByUser(buildOverridesByUser(permData.userRows));
      setMigrated(permData.migrated);
    } catch (err) {
      setError("Could not read staff accounts or permissions: " + (err instanceof Error ? err.message : String(err))
        + " - verify Supabase migrations 008 and 031 are applied.");
    } finally {
      setLoading(false);
    }
  }, []);

  // oxlint-disable-next-line react/set-state-in-effect -- roster & permissions arrive from Supabase, not the store
  useEffect(() => { void load(); }, [load]);

  const drawerUser = useMemo(
    () => (drawerUserId ? rows.find((r) => r.id === drawerUserId) ?? null : null),
    [drawerUserId, rows],
  );

  if (session.state !== "signedIn") return null;
  if (session.role !== "Admin") {
    return (
      <>
        <PageHead title="Master User & Access" sub="This page is only available to the Admin role." />
        <Card title="Restricted"><p className="muted">Ask an Admin to change your role or access permissions.</p></Card>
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

  async function commitProfile(row: ProfileRow) {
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
    setSavingRow(row.id);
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
      setSavingRow("");
    }
  }

  function cycleCell(role: NonAdminRole, key: PermKey, next: PermLevel) {
    setDraftMatrix((prev) => ({
      ...prev,
      [role]: { ...prev[role], [key]: next },
    }));
  }

  async function saveMatrix() {
    const changes = diffMatrix(savedMatrix, draftMatrix);
    if (!changes.length) return;
    setSavingMatrix(true);
    try {
      await saveRolePermissions(changes);
      const summary = changes
        .slice(0, 6)
        .map((c) => `${c.role}.${c.perm_key}=${c.level}`)
        .join(", ");
      const extra = changes.length > 6 ? ` (+${changes.length - 6} more)` : "";
      store.audit("UPDATE", "Access Matrix", `Updated ${changes.length} cell(s): ${summary}${extra}`);
      store.save();
      toast(`Saved ${changes.length} department permission ${changes.length === 1 ? "change" : "changes"}`, "ok");
      await load();
    } catch (err) {
      toast("Matrix save failed: " + (err instanceof Error ? err.message : String(err)), "err");
    } finally {
      setSavingMatrix(false);
    }
  }

  async function commitOverrides(
    user: ProfileRow,
    upserts: { perm_key: PermKey; level: PermLevel }[],
    deleteKeys: PermKey[],
  ) {
    setSavingDrawer(true);
    try {
      await saveUserOverrides(user.id, upserts, deleteKeys);
      const parts: string[] = [];
      if (upserts.length) parts.push(`set ${upserts.map((u) => `${u.perm_key}=${u.level}`).join(", ")}`);
      if (deleteKeys.length) parts.push(`reset ${deleteKeys.join(", ")} to dept`);
      store.audit("UPDATE", "User Access Override", `${user.email || user.id}: ${parts.join("; ")}`);
      store.save();
      toast("Saved overrides for " + (user.email || user.full_name), "ok");
      setDrawerUserId(null);
      await load();
    } catch (err) {
      toast("Override save failed: " + (err instanceof Error ? err.message : String(err)), "err");
    } finally {
      setSavingDrawer(false);
    }
  }

  function deptPermsFor(role: string): PermMap {
    if ((NON_ADMIN_ROLES as readonly string[]).includes(role)) {
      return savedMatrix[role as NonAdminRole];
    }
    return defaultPermsForRole(role);
  }

  return (
    <>
      <PageHead
        title="Master User & Access"
        sub="Manage department default permissions, per-email overrides, and staff account roles. Admin always retains full access."
        actions={<Btn onClick={() => void load()}>Reload</Btn>}
      />

      <div className="access-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "matrix"}
          className={`access-tab${activeTab === "matrix" ? " active" : ""}`}
          onClick={() => setActiveTab("matrix")}
        >
          Department Matrix
          <span className="access-tab-count">{NON_ADMIN_ROLES.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "staff"}
          className={`access-tab${activeTab === "staff" ? " active" : ""}`}
          onClick={() => setActiveTab("staff")}
        >
          Staff &amp; Email Overrides
          <span className="access-tab-count">{rows.length}</span>
        </button>
      </div>

      {loading && <Card title="Loading"><p className="muted">Loading staff accounts and permission matrix...</p></Card>}
      {error && <Card title="Load error"><p className="login__error">{error}</p></Card>}

      {!loading && !error && activeTab === "matrix" && (
        <MatrixTab
          matrix={draftMatrix}
          savedMatrix={savedMatrix}
          migrated={migrated}
          saving={savingMatrix}
          onCycle={cycleCell}
          onDiscard={() => setDraftMatrix(cloneMatrix(savedMatrix))}
          onSave={() => void saveMatrix()}
        />
      )}

      {!loading && !error && activeTab === "staff" && (
        <>
          <Card title="Staff accounts & per-email overrides" hint="Overrides apply on top of the person's department row and take effect on next sync." tight>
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
                  label: "Department / Role", render: (r) => (
                    <Select options={ROLE_OPTIONS} value={draftOf(r).role}
                      onChange={(v) => patchDraft(r.id, { role: v })} />
                  ),
                },
                {
                  label: "Overrides", render: (r) => {
                    if (r.role === "Admin") {
                      return <span className="override-pill override-pill--locked">Full access (locked)</span>;
                    }
                    const count = Object.keys(overridesByUser[r.id] ?? {}).length;
                    return (
                      <div className="btn-row">
                        <span className={count ? "override-pill override-pill--custom" : "override-pill override-pill--inherit"}>
                          {count ? `${count} ${count === 1 ? "override" : "overrides"}` : "Inherits dept"}
                        </span>
                        <Btn onClick={() => setDrawerUserId(r.id)}>Configure</Btn>
                      </div>
                    );
                  },
                },
                { label: "Last change", cls: "mono", render: (r) => when(r.updated_at) },
                {
                  label: "Save", render: (r) => (
                    <div className="btn-row">
                      {r.id === me.id && <Tag>you</Tag>}
                      {adminCount === 1 && r.role === "Admin" && <Tag>last Admin</Tag>}
                      {r.pw_temp && <Tag>temp password</Tag>}
                      <Btn variant="primary" disabled={savingRow === r.id} onClick={() => void commitProfile(r)}>
                        {savingRow === r.id ? "Saving..." : "Save"}
                      </Btn>
                    </div>
                  ),
                },
              ]}
            />
          </Card>

          <Card title="Account administration notes">
            <dl className="kv">
              <dt>Department matrix &amp; overrides</dt><dd>Saved to Supabase immediately and enforced both in the UI and in database row-level security.</dd>
              <dt>Create an account</dt><dd>Run supabase\create-user.ps1, or Authentication &gt; Add user in the Supabase Dashboard.</dd>
              <dt>Reset someone&apos;s password</dt><dd>Each person changes their own (name chip, or &apos;Forgot your password?&apos; on the sign-in screen).</dd>
              <dt>Revoke access</dt><dd>Delete the account in Supabase Authentication. Deleting only the profile row does NOT sign anyone out.</dd>
            </dl>
          </Card>
        </>
      )}

      {drawerUser && (
        <OverrideDrawer
          user={drawerUser}
          deptPerms={deptPermsFor(drawerUser.role)}
          savedOverrides={overridesByUser[drawerUser.id] ?? {}}
          migrated={migrated}
          saving={savingDrawer}
          onClose={() => setDrawerUserId(null)}
          onSave={(upserts, deleteKeys) => void commitOverrides(drawerUser, upserts, deleteKeys)}
        />
      )}
    </>
  );
}
