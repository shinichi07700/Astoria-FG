import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { Db, Fg } from "../../lib/store/types";
import { sortFgRecentCompare } from "../../lib/store/createStore";
import { getSupabase } from "../../lib/supabase";
import { useDb, useRbac, useStore, useSyncEngine } from "../../store/StoreProvider";
import { useSession } from "../auth/SessionProvider";
import {
  Btn, Card, CheckRow, Chip, ComboBox, DataTable, Field, Modal, PageHead, StatusPill, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { deriveSku, overflowMessage } from "./derive";
import { saveNewFg } from "./fgCloud";
import { brandCustomerIds } from "../../lib/brandOptions";

const CHIPS = ["ALL", "Aktif", "Pending BPOM", "Non Aktif", "DISCONTINUE"] as const;
type ChipFilter = typeof CHIPS[number];

export function blankFg(): Fg {
  return {
    id: "", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "",
  };
}

function isIssued(f: Fg): boolean {
  return !!(f.brandId && f.formulaId && f.packagingId);
}

export function FgPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditFG();
  const [filter, setFilter] = useState<ChipFilter>("ALL");
  const [editor, setEditor] = useState<{ row: Fg; isNew: boolean } | null>(null);
  const [revF, setRevF] = useState<Fg | null>(null);
  const [revP, setRevP] = useState<Fg | null>(null);

  const legacyCount = db.fgs.filter((f) => f.id.includes("|") && !(f.brandId && f.seq)).length;
  const rows = (() => {
    const list = db.fgs.slice().sort(sortFgRecentCompare);
    if (filter === "ALL") return list;
    if (filter === "DISCONTINUE") return list.filter((f) => f.discontinue);
    return list.filter((f) => f.status === filter && (filter !== "Aktif" || !f.discontinue));
  })();

  const cols: Col<Fg>[] = [
    {
      label: "F/G Product Code",
      render: (f) => (
        <span>
          <b>{f.kodeFG || f.id}</b>{" "}
          <button type="button" className="linkish" title="Copy code"
            onClick={() => { void navigator.clipboard?.writeText(f.kodeFG || f.id); toast("Copied: " + (f.kodeFG || f.id), "ok"); }}>
            copy
          </button>
        </span>
      ),
    },
    { label: "Description", render: (f) => f.deskripsi },
    { label: "Status", render: (f) => <StatusPill status={f.status} /> },
    { label: "Brand", render: (f) => f.brandId || "—" },
    { label: "Formula Code", render: (f) => f.formulaId || f.ffs || "—" },
    { label: "Packaging Code", render: (f) => f.packagingId || f.fps || "—" },
    { label: "NA", render: (f) => f.kodeNA || <span className="hint">Pending</span> },
    { label: "NA expiry", render: (f) => f.tglExpire || "—" },
    { label: "Disc.", render: (f) => f.discontinue ? <Tag>Yes</Tag> : "" },
    { label: "Modified", render: (f) => `${f.diubahOleh} · ${f.waktuUpdate}` },
    {
      label: "Actions",
      render: (f) => can ? (
        <div className="btn-row">
          <Btn onClick={() => setEditor({ row: { ...f }, isNew: false })}>Edit</Btn>
          {isIssued(f) && <Btn title="Revise formula" onClick={() => setRevF(f)}>Rev F</Btn>}
          {isIssued(f) && <Btn title="Revise packaging" onClick={() => setRevP(f)}>Rev P</Btn>}
          <Btn variant="danger" onClick={() => confirm(`Delete ${f.kodeFG || f.id}? This cannot be undone.`, () => {
            store.deleteFG(f.id); toast("F/G deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master F/G" sub={`${db.fgs.length} SKUs · code = brand + application + form + seq + size + revision`}
        actions={<>
          <Btn onClick={() => store.exportMasterCSV()}>Export CSV</Btn>
          {can && <Btn variant="primary" onClick={() => setEditor({ row: blankFg(), isNew: true })}>New F/G</Btn>}
        </>} />
      {legacyCount > 0 && (
        <Card title="Legacy rows detected" hint={`${legacyCount} rows use the old formula|packaging ids`} tight>
          <p style={{ margin: 0, fontSize: 13 }}>
            These rows can still be edited. Use <b>Control → SKU Recode</b> (Admin) to assign the 13-character code;
            the legacy code is kept as an alias.
          </p>
        </Card>
      )}
      <Card title="F/G list" actions={
        <div className="btn-row">
          {CHIPS.map((c) => <Chip key={c} active={filter === c} onClick={() => setFilter(c)}>{c}</Chip>)}
        </div>
      } tight>
        <DataTable cols={cols} rows={rows} getKey={(f) => f.id} emptyText="No SKUs match this filter." />
      </Card>
      {editor && <FgEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
      {revF && <RevFormulaDialog row={revF} onClose={() => setRevF(null)} />}
      {revP && <RevPackagingDialog row={revP} onClose={() => setRevP(null)} />}
    </>
  );
}

export function FgEditor({ row, isNew, onClose }: { row: Fg; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const session = useSession();
  const engine = useSyncEngine();
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Fg>(row);
  const issued = !isNew && isIssued(row);
  const legacy = !issued && !!(draft.ffs || draft.fps);
  const rights = rbac.fgRights();

  const brand = db.brands.find((b) => b.id === draft.brandId);
  const brandCustomers = brand ? brandCustomerIds(brand) : [];
  const formula = db.formulas.find((f) => f.id === draft.formulaId);
  const pack = db.packagings.find((p) => p.id === draft.packagingId);
  const formulaOpts: [string, string][] = db.formulas
    .filter((f) => !brand || !f.customerId || brandCustomers.includes(f.customerId))
    .map((f) => [f.id, `${f.id} — ${f.productName || f.kategori}${f.dosageForm ? ` (${f.dosageForm})` : ""}`]);
  const packOpts: [string, string][] = db.packagings
    .filter((p) => !brand || !p.customerId || brandCustomers.includes(p.customerId))
    .map((p) => [p.id, `${p.id} — ${p.productName || "packaging"} · ${p.volumeMl} mL rev ${p.revisi}`]);
  const derived = draft.brandId && draft.formulaId && draft.packagingId
    ? deriveSku(db, draft)
    : null;
  const previewStatus = Engine.evaluateStatus(
    draft.formulaId || draft.ffs, draft.packagingId || draft.fps, draft.kodeNA, draft.tglExpire, draft.discontinue,
  );

  async function save() {
    if (saving) return;
    if (issued) {
      const next: Fg = { ...draft, ffs: draft.formulaId, fps: draft.packagingId };
      store.saveFG({ ...next, app: row.app, form: row.form, seq: row.seq, sizeLetter: row.sizeLetter, nettoMl: row.nettoMl, rev: row.rev, kodeFG: row.kodeFG }, false, row.id);
      toast("F/G updated", "ok"); onClose(); return;
    }
    if (legacy) {
      if (!draft.ffs.trim() || !draft.fps.trim()) return toast("Formula Code and Packaging Code are required", "err");
      store.saveFG({ ...draft, formulaId: draft.ffs, packagingId: draft.fps }, isNew, isNew ? null : row.id);
      toast("F/G updated", "ok"); onClose(); return;
    }
    if (!draft.brandId) return toast("Brand is required", "err");
    if (!draft.formulaId) return toast("Formula is required", "err");
    if (!formula) return toast("Formula not found", "err");
    if (!Engine.appOf(formula.kategori)) return toast("Formula has no category", "err");
    if (!formula.dosageForm) return toast("Formula has no dosage form", "err");
    if (!draft.packagingId || !pack) return toast("Packaging Code is required", "err");

    if (!isNew) {
      const d = deriveSku(db, draft);
      if (d.overflow) return toast(overflowMessage(d.overflow), "err");
      if (!Engine.validSkuCode(d.kode)) return toast("Invalid SKU code", "err");
      const next: Fg = {
        ...draft, ffs: draft.formulaId, fps: draft.packagingId,
        app: d.app, form: d.form, seq: d.seq, sizeLetter: d.sizeLetter,
        nettoMl: d.nettoMl, rev: d.rev, kodeFG: d.kode, id: draft.id,
      };
      store.saveFG(next, false, row.id);
      toast("F/G saved", "ok"); onClose(); return;
    }

    const localD = deriveSku(db, draft);
    if (localD.overflow) return toast(overflowMessage(localD.overflow), "err");
    if (!Engine.validSkuCode(localD.kode)) return toast("Invalid SKU code", "err");
    if (db.fgs.some((f) => f.kodeFG === localD.kode || f.id === localD.kode)) return toast("SKU already exists", "err");

    setSaving(true);
    try {
      const online = session.state === "signedIn" && (typeof navigator === "undefined" || navigator.onLine);
      let client = null;
      if (online) { try { client = getSupabase(); } catch { client = null; } }
      const res = await saveNewFg({
        client, db, draft, local: db.fgs, pending: engine?.pendingMarks() ?? [],
      });
      if (res.kind === "overflow") return toast(overflowMessage(res.overflow), "err");
      if (res.kind === "duplicate") return toast(`SKU already exists: ${res.kode}`, "err");
      if (res.kind === "conflict") return toast("Could not reserve a unique SKU code — please try Save again", "err");
      store.saveFG(res.rec, true, null);
      toast(res.refreshed ? `F/G saved — code auto-updated to ${res.rec.kodeFG}` : "F/G saved", "ok");
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Save failed", "err");
    } finally {
      setSaving(false);
    }
  }

  const lockSegments = issued;
  return (
    <Modal wide title={isNew ? "New F/G" : `Edit ${row.kodeFG || row.id}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        {legacy ? (
          <>
            <Field label="Formula Code"><TextInput value={draft.ffs} onChange={(e) => setDraft({ ...draft, ffs: e.target.value })} /></Field>
            <Field label="Packaging Code"><TextInput value={draft.fps} onChange={(e) => setDraft({ ...draft, fps: e.target.value })} /></Field>
          </>
        ) : issued ? (
          <Field label="Code segments" hint="Frozen for issued SKUs — use Rev F / Rev P to change formula or packaging">
            <TextInput value={`${row.brandId} · ${row.app}/${row.form} · seq ${row.seq} · size ${row.sizeLetter} · ${row.nettoMl} mL · rev ${row.rev}`} disabled />
          </Field>
        ) : (
          <>
            <Field label="Brand">
              <ComboBox options={[["", "— select brand —"], ...db.brands.map((b) => [b.id, `${b.id} — ${b.name}`] as [string, string])]}
                value={draft.brandId} onChange={(v) => setDraft({ ...draft, brandId: v, formulaId: "", packagingId: "" })} />
            </Field>
            <Field label="Formula Code">
              {formulaOpts.length
                ? <ComboBox options={[["", "— select formula —"], ...formulaOpts]} value={draft.formulaId}
                    onChange={(v) => setDraft({ ...draft, formulaId: v })} />
                : <span className="hint">No formulas for this brand's customer.</span>}
            </Field>
            <Field label="Packaging Code">
              {packOpts.length
                ? <ComboBox options={[["", "— select packaging —"], ...packOpts]} value={draft.packagingId}
                    onChange={(v) => setDraft({ ...draft, packagingId: v })} />
                : <span className="hint">No packaging for this brand's customer.</span>}
            </Field>
          </>
        )}
        <Field label="Product description">
          <TextInput value={draft.deskripsi} disabled={!rights?.desc}
            onChange={(e) => setDraft({ ...draft, deskripsi: e.target.value })} />
        </Field>
        <Field label="NA code">
          <TextInput value={draft.kodeNA} disabled={!rights?.na}
            onChange={(e) => setDraft({ ...draft, kodeNA: e.target.value })} />
        </Field>
        <Field label="NA expiry date">
          <TextInput type="date" value={draft.tglExpire} disabled={!rights?.exp}
            onChange={(e) => setDraft({ ...draft, tglExpire: e.target.value })} />
        </Field>
        <Field label="Discontinue / revision flag">
          <CheckRow label="Discontinued" checked={draft.discontinue} onChange={(v) => setDraft({ ...draft, discontinue: v })} />
        </Field>
      </div>
      {!legacy && (
        <div className="card" style={{ marginTop: 12, background: "#fbf7f2" }}>
          <div className="card-body">
            <div><b>SKU preview</b> {lockSegments && <span className="hint">(segments frozen — use Rev F / Rev P)</span>}</div>
            <div style={{ fontSize: 20, letterSpacing: 1, margin: "6px 0" }}>{derived?.overflow ? "—" : derived?.kode || draft.kodeFG || "—"}</div>
            {derived?.overflow && (
              <div style={{ color: "#b42318", fontWeight: 600, marginBottom: 6 }}>{overflowMessage(derived.overflow)}</div>
            )}
            <div className="hint">
              Brand {draft.brandId || "—"} · App {derived?.app || "—"} · Form {derived?.form || "—"} ·
              Seq {derived?.seq ?? "—"} · Size {derived?.sizeLetter || "—"} · Netto {derived?.nettoMl ?? "—"} mL · Rev {derived?.rev ?? "—"}
            </div>
            <div style={{ marginTop: 6 }}>Status preview: <StatusPill status={previewStatus} /></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function availableFormulas(db: Db, row: Fg): [string, string][] {
  return db.formulas
    .filter((f) => f.id !== row.formulaId && Engine.appOf(f.kategori) === row.app && (!row.form || f.dosageForm === row.form))
    .map((f) => [f.id, `${f.id} — ${f.productName || f.kategori} (${f.dosageForm})`]);
}

export function RevFormulaDialog({ row, onClose }: { row: Fg; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [fid, setFid] = useState("");
  const opts = availableFormulas(db, row);

  function apply() {
    if (!fid) return toast("Select the new formula", "err");
    confirm(`Revise formula for ${row.kodeFG}? NA code and expiry will be cleared.`, () => {
      const result = store.reviseFormulaFG(row.id, fid);
      if (!result) return toast("F/G or formula not found", "err");
      if ("error" in result) {
        return toast(result.error === "form"
          ? "Selected formula has no dosage form"
          : "Formula category/dosage form does not match this F/G", "err");
      }
      toast("Formula revised — NA cleared for BPOM recertification", "ok");
      onClose();
    }, "Yes, revise");
  }

  return (
    <Modal title={`Revise formula · ${row.kodeFG}`} onClose={onClose}
      actions={[{ label: "Revise formula", cls: "primary", onClick: apply }]}>
      <p style={{ marginTop: 0, fontSize: 13 }}>
        Current formula <b>{row.formulaId || row.ffs}</b> ({row.app}/{row.form}). The code stays the same.
      </p>
      {opts.length
        ? <ComboBox options={[["", "— select replacement —"], ...opts]} value={fid} onChange={setFid} />
        : <p className="hint">No other matching formula revision is available.</p>}
    </Modal>
  );
}

export function RevPackagingDialog({ row, onClose }: { row: Fg; onClose: () => void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [pid, setPid] = useState("");
  const opts: [string, string][] = db.packagings
    .filter((p) => p.id !== row.packagingId && Number(p.volumeMl) === Number(row.nettoMl) && Number(p.revisi) > row.rev)
    .map((p) => [p.id, `${p.id} — rev ${p.revisi} · ${p.volumeMl} mL`]);

  function apply() {
    if (!pid) return toast("Select the new packaging revision", "err");
    confirm(`Revise packaging for ${row.kodeFG}? A new revision code is issued and NA is cleared.`, () => {
      const result = store.revisePackagingFG(row.id, pid);
      if (!result) return toast("F/G or packaging not found", "err");
      if ("error" in result) {
        return toast(result.error === "netto"
          ? "Packaging netto must match the current netto"
          : "Packaging revision must be higher than the current revision", "err");
      }
      toast(`Packaging revised — new code ${result.kodeFG}`, "ok");
      onClose();
    }, "Yes, revise");
  }

  return (
    <Modal title={`Revise packaging · ${row.kodeFG}`} onClose={onClose}
      actions={[{ label: "Revise packaging", cls: "primary", onClick: apply }]}>
      <p style={{ marginTop: 0, fontSize: 13 }}>
        Current packaging <b>{row.packagingId || row.fps}</b> at revision {row.rev}, netto {row.nettoMl} mL.
      </p>
      {opts.length
        ? <ComboBox options={[["", "— select newer revision —"], ...opts]} value={pid} onChange={setPid} />
        : <p className="hint">No newer packaging revision with the same netto is available.</p>}
    </Modal>
  );
}
