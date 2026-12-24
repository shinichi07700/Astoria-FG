import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Btn, Card, Field, PageHead, Select, TextInput, useConfirm, useToast,
} from "../../ui/primitives";
import { SYNC_LABEL, useDb, useStore, useSyncEngine, useSyncStatus } from "../../store/StoreProvider";
import { useSession, useSessionOps } from "../auth/SessionProvider";
import { signOut, upsertProfile } from "../../lib/auth";
import { getSupabase } from "../../lib/supabase";
import type { Json } from "../../lib/database.types";
import { ROLES } from "../../lib/rbac";
import { buildDemoPipeline } from "../../lib/store/demoSeed";
import {
  cutoffUtc, floorDate, fmtBytes, fmtOldest, loadAuditStats, pruneAudit, RETENTION_DAYS,
  type AuditStats,
} from "../audit/prune";

const ROLE_OPTIONS = ROLES.map((r) => [r, r] as [string, string]);

type StatState = AuditStats | "loading" | "error";

const EMPTY_OCR_HOOKS = { formula: "", lab: "", stab: "", machine: "", customerPo: "", packaging: "" };
type OcrHookKey = keyof typeof EMPTY_OCR_HOOKS;

export function SettingsPage() {
  const session = useSession();
  const db = useDb();
  const store = useStore();
  const engine = useSyncEngine();
  const ops = useSessionOps();
  const syncStatus = useSyncStatus();
  const toast = useToast();
  const confirm = useConfirm();

  /* Seed from the session: startCloudSync mirrors it into meta.user only after
     mount, so db.meta still holds the previous acting user on the first render. */
  const [name, setName] = useState(session.state === "signedIn" ? session.user.email : db.meta.user.name);
  const [email, setEmail] = useState(session.state === "signedIn" ? session.user.email : db.meta.user.email);
  const [role, setRole] = useState(session.state === "signedIn" ? session.role : db.meta.user.role);
  const [warn, setWarn] = useState(String(db.meta.expWarnDays || 90));
  const [ocrHooks, setOcrHooks] = useState(EMPTY_OCR_HOOKS);
  const [stats, setStats] = useState<StatState>("loading");
  /* oxlint-disable-next-line react/purity -- retention floor is computed when the page opens */
  const [pruneDay, setPruneDay] = useState(floorDate(Date.now()));
  /* oxlint-disable-next-line react/purity -- retention floor is time-based, not render state */
  const floor = floorDate(Date.now());
  const fileRef = useRef<HTMLInputElement>(null);

  const loadStats = useCallback(() => {
    setStats("loading");
    loadAuditStats()
      .then((s) => setStats(s))
      .catch(() => setStats("error"));
  }, []);

  /* oxlint-disable-next-line react/set-state-in-effect -- audit stats arrive from Supabase, not the store */
  useEffect(() => { loadStats(); }, [loadStats]);

  const signedInRole = session.state === "signedIn" ? session.role : "";
  /* oxlint-disable-next-line react/set-state-in-effect -- webhook URLs arrive from Supabase, not the store */
  useEffect(() => {
    if (session.state !== "signedIn" || signedInRole !== "Admin") return;
    let cancelled = false;
    void getSupabase()
      .from("meta_kv")
      .select("value")
      .eq("key", "ocr_webhooks")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { toast("Could not load PDF import webhooks: " + error.message, "err"); return; }
        const v = data?.value && typeof data.value === "object" && !Array.isArray(data.value)
          ? data.value as unknown as Record<string, unknown>
          : {};
        setOcrHooks({
          formula: typeof v.formula === "string" ? v.formula : "",
          lab: typeof v.lab === "string" ? v.lab : "",
          stab: typeof v.stab === "string" ? v.stab : "",
          machine: typeof v.machine === "string" ? v.machine : "",
          customerPo: typeof v.customerPo === "string" ? v.customerPo : "",
          packaging: typeof v.packaging === "string" ? v.packaging : "",
        });
      });
    return () => { cancelled = true; };
  }, [session.state, signedInRole, toast]);

  if (session.state !== "signedIn" || session.role !== "Admin") {
    return (
      <>
        <PageHead title="Settings & Data" sub="This page is only available to the Admin role." />
        <Card title="Restricted">
          <p className="muted">Ask an Admin to change the acting user, parameters, backups or data reset.</p>
        </Card>
      </>
    );
  }

  const roleLocked = session.role !== "Admin";

  function save() {
    const user = { name: name.trim() || "User", email: email.trim(), role };
    store.saveSettings(user, Math.max(1, Math.round(Number(warn) || 90)));
    if (session.state === "signedIn") {
      upsertProfile({
        id: session.user.id,
        full_name: user.name,
        role: user.role,
        email: user.email || session.user.email,
      }).catch(() => {});
    }
    void ops.reload();
    toast("Settings saved");
  }

  async function saveOcrHooks() {
    const value = {
      formula: ocrHooks.formula.trim(),
      lab: ocrHooks.lab.trim(),
      stab: ocrHooks.stab.trim(),
      machine: ocrHooks.machine.trim(),
      customerPo: ocrHooks.customerPo.trim(),
      packaging: ocrHooks.packaging.trim(),
    };
    const { error } = await getSupabase()
      .from("meta_kv")
      .upsert({ key: "ocr_webhooks", value: value as unknown as NonNullable<Json> }, { onConflict: "key" });
    if (error) { toast("Webhook save failed: " + error.message, "err"); return; }
    setOcrHooks(value);
    toast("PDF import webhooks saved");
  }

  function patchHook(key: OcrHookKey, value: string) {
    setOcrHooks((h) => ({ ...h, [key]: value }));
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      store.importJSON(await file.text());
      toast("Backup restored");
    } catch (e) {
      toast("Import failed: " + (e instanceof Error ? e.message : String(e)), "err");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function prune() {
    if (!cutoffUtc(pruneDay)) { toast("Pick a cutoff date first.", "err"); return; }
    confirm(
      `Permanently delete every audit entry older than ${pruneDay} (WIB)? This cannot be undone.`,
      () => {
        pruneAudit(pruneDay).then((res) => {
          /* Keep the local working copy in step: drop what the server dropped,
             then append the prune action itself. */
          db.audit = db.audit.filter((a) => (a.ts || "").slice(0, 10) >= pruneDay);
          store.audit("DELETE", "Audit Log", `pruned ${res.removed} rows older than ${pruneDay} (WIB)`);
          store.save();
          void engine?.flush();
          toast(res.removed + " audit entries pruned");
          loadStats();
        }).catch((e) => toast("Prune failed: " + (e instanceof Error ? e.message : String(e)), "err"));
      },
      "Prune",
    );
  }

  return (
    <>
      <PageHead
        title="Settings & Data"
        sub="Signed-in staff account, warning parameters and data management. Supabase is the system of record; this browser keeps a fast working copy."
      />

      <Card
        title="Cloud database (Supabase)"
        actions={
          <>
            <Btn variant="primary" onClick={() => { void engine?.flush(); toast("Sync started"); }}>Sync now</Btn>
            <Btn variant="danger" onClick={() => { void signOut(); }}>Sign out</Btn>
          </>
        }
      >
        <dl className="kv">
          <dt>Status</dt><dd>{SYNC_LABEL[syncStatus]}</dd>
          <dt>Account</dt><dd>{session.user.email || "-"}</dd>
          <dt>Role</dt><dd>{session.role}</dd>
          <dt>Queued changes</dt><dd>{String(engine?.pendingCount() ?? 0)}</dd>
        </dl>
      </Card>

      <Card
        title="Acting user & parameters"
        actions={<Btn variant="primary" onClick={save}>Save settings</Btn>}
      >
        <div className="form-grid">
          <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Email"><TextInput value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field
            label="Role"
            hint={roleLocked ? "Only Admin can change roles." : "The role labels audit entries and controls which master-data fields you can edit."}
          >
            <Select
              options={ROLE_OPTIONS}
              value={role}
              onChange={setRole}
              disabled={roleLocked}
              title={roleLocked ? "Only Admin can change roles" : undefined}
            />
          </Field>
          <Field label="NA expiry warning window (days)">
            <TextInput type="number" step="1" min="1" value={warn} onChange={(e) => setWarn(e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card
        title="PDF import webhooks"
        actions={<Btn variant="primary" onClick={() => { void saveOcrHooks(); }}>Save webhooks</Btn>}
      >
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.8, lineHeight: 1.6 }}>
          Full production POST webhook URL from each n8n workflow. Leave a field blank to use the
          server default. The <code>X-Astoria-Token</code> header is still attached server-side.
        </p>
        <div className="form-grid">
          <Field label="Composition (Master Formula)">
            <TextInput type="url" placeholder="https://…/webhook/astoria/formula-ocr"
              value={ocrHooks.formula} onChange={(e) => patchHook("formula", e.target.value)} />
          </Field>
          <Field label="Lab specification">
            <TextInput type="url" placeholder="https://…/webhook/astoria/lab-ocr"
              value={ocrHooks.lab} onChange={(e) => patchHook("lab", e.target.value)} />
          </Field>
          <Field label="Stability">
            <TextInput type="url" placeholder="https://…/webhook/astoria/stability-ocr"
              value={ocrHooks.stab} onChange={(e) => patchHook("stab", e.target.value)} />
          </Field>
          <Field label="Machine setup">
            <TextInput type="url" placeholder="https://…/webhook/astoria/machine-ocr"
              value={ocrHooks.machine} onChange={(e) => patchHook("machine", e.target.value)} />
          </Field>
          <Field label="Customer PO">
            <TextInput type="url" placeholder="https://…/webhook/astoria/customer-po-ocr"
              value={ocrHooks.customerPo} onChange={(e) => patchHook("customerPo", e.target.value)} />
          </Field>
          <Field label="Final Product Sheet (FPS / Packaging)">
            <TextInput type="url" placeholder="https://…/webhook/astoria/packaging-ocr"
              value={ocrHooks.packaging} onChange={(e) => patchHook("packaging", e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card
        title="Data management"
        actions={
          <>
            <Btn onClick={() => { store.exportJSON(); }}>Export backup (JSON)</Btn>
            <Btn onClick={() => fileRef.current?.click()}>Import backup (JSON)</Btn>
            <Btn onClick={() => { store.exportMasterCSV(); }}>Export Master F/G CSV</Btn>
            <Btn
              variant="danger"
              onClick={() => confirm("Replace ALL current data with the sample dataset?", () => {
                store.resetToSample();
                toast("Sample data restored");
              })}
            >
              Reset to sample data
            </Btn>
          </>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e: ChangeEvent<HTMLInputElement>) => { void importFile(e.target.files?.[0]); }}
        />
      </Card>

      <Card
        title="Audit log housekeeping"
        actions={<Btn onClick={loadStats}>Refresh stats</Btn>}
      >
        <dl className="kv">
          <dt>Total entries</dt>
          <dd>{stats === "loading" ? "..." : stats === "error" ? "-" : String(stats.row_count)}</dd>
          <dt>Oldest entry (WIB)</dt>
          <dd>{stats === "loading" ? "..." : stats === "error" ? "-" : fmtOldest(stats.oldest)}</dd>
          <dt>Table size</dt>
          <dd>{stats === "loading" ? "..." : stats === "error" ? "-" : fmtBytes(stats.size_bytes)}</dd>
        </dl>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <Field
            label="Prune entries older than (WIB date)"
            hint={`Retention floor: the last ${RETENTION_DAYS} days can never be pruned - the server refuses a newer cutoff.`}
          >
            <TextInput
              type="date"
              min={floor}
              value={pruneDay}
              onChange={(e) => setPruneDay(e.target.value)}
            />
          </Field>
        </div>
        <div className="btn-row" style={{ marginTop: 10 }}>
          <Btn variant="danger" onClick={prune}>Prune older entries</Btn>
        </div>
      </Card>

      <Card
        title="Demo pipeline (end-to-end sample)"
        actions={
          <Btn
            variant="primary"
            onClick={() => confirm(
              "Load the demo pipeline? This adds sample master data and documents to the current dataset.",
              () => {
                try {
                  const res = buildDemoPipeline(store);
                  toast(res.message || "Demo pipeline loaded", res.alreadyLoaded ? "err" : undefined);
                } catch (e) {
                  toast("Demo build failed: " + (e instanceof Error ? e.message : String(e)), "err");
                }
              },
              "Load demo",
            )}
          >
            Load demo pipeline
          </Btn>
        }
      >
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.8, lineHeight: 1.6 }}>
          Builds a fully-linked sample chain on top of the current data: a Master Customer, three Master
          Suppliers (with the raw &amp; related materials linked to them), a Confirmed Sales Order, PPIC
          netting (PR + call-off + campaign), Purchase Orders, received &amp; QA-released lots, staging,
          line clearances, bulk mixing, a BTIP transfer, packing and an APPROVED release (FR-QC-06). It
          stops at the approved packing WO so you can raise the FG receipt and the Surat Jalan live.
        </p>
      </Card>

      <Card title="Business rules implemented (v1)">
        <div style={{ fontSize: 12.8, lineHeight: 1.7 }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li><b>Kode Produk F/G (col A)</b> = Formula Code + '-' + Packaging Code (fallback to whichever exists).</li>
            <li><b>Status F/G (col C)</b>: Discontinue flag &rarr; Non Aktif; missing Formula Code or Packaging Code &rarr; Non Aktif; missing Kode NA &rarr; Pending BPOM; expired Tgl Expire NA &rarr; Non Aktif; otherwise Aktif.</li>
            <li><b>Audit</b>: every change stores user + WIB timestamp (GMT+7), like columns H and I.</li>
            <li><b>BOM</b>: complete material list - section A formula (bulk) raw materials per batch, section B kemas components per piece, with loss %, supported-by and Accurate item codes.</li>
            <li><b>Simulation</b>: gross = qty/unit x order qty x (1+loss%). Stocked items: on-hand part &rarr; Material Request, shortage &rarr; Purchase Request. Non-stock items: fully Purchase Request.</li>
            <li><b>Next pass (v2)</b>: internal SO from Marketing, Proforma Invoice / Invoice for finance with Accurate code export.</li>
          </ul>
        </div>
      </Card>
    </>
  );
}
