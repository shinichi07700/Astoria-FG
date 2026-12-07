import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Packaging, PackagingLine } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, TextArea, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { packagingError } from "./validate";

const KEMAS_CATS = /^(PKG|AUX|PM$|AX$)/;

const emptyPackaging = (): Packaging => ({
  id: "", customerId: "", urutanVarian: 0, productName: "", volumeMl: 0, fillTolPct: 0, revisi: 1,
  inkjetSyntax: "", note: "", variants: [], container: [], machines: [], steps: [],
  storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
});

function splitList(text: string): string[] {
  return text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
}

export function PackagingsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("packagings");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Packaging | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.packagings.filter((p) =>
      !needle || p.id.toLowerCase().includes(needle) || p.productName.toLowerCase().includes(needle),
    ).slice().sort((a, b) => a.id.localeCompare(b.id));
  }, [db.packagings, q]);

  const cols: Col<Packaging>[] = [
    { label: "FPS code", render: (p) => <b>{p.id}</b> },
    { label: "Customer", render: (p) => (db.customers.find((c) => c.id === p.customerId)?.name ?? p.customerId) || "—" },
    { label: "Product", render: (p) => p.productName || "—" },
    { label: "Netto", cls: "num", render: (p) => `${Engine.fmtNum(p.volumeMl)} mL` },
    { label: "Rev", render: (p) => `r${p.revisi}` },
    {
      label: "Fill band",
      render: (p) => `${p.fillMinMl ?? "—"}–${p.fillMaxMl ?? "—"} mL ±${Engine.fmtNum(p.fillTolPct)}%`,
    },
    { label: "Components", render: (p) => `${p.lines.length} lines` },
    {
      label: "Actions",
      render: (p) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...p, lines: p.lines.map((l) => ({ ...l })) }); setOriginalId(p.id); }}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete packaging ${p.id}? F/G rows keep their code.`, () => {
            store.deleteMaster("packaging", p.id); toast("Packaging deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master Packaging (FPS)" sub={`${db.packagings.length} packaging codes`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyPackaging()); setOriginalId(null); }}>New packaging</Btn> : undefined} />
      <Card title="Packaging" tight actions={<TextInput placeholder="Search code or product…" value={q} onChange={(e) => setQ(e.target.value)} />}>
        <DataTable cols={cols} rows={rows} getKey={(p) => p.id} emptyText="No packaging codes match." />
      </Card>
      {draft && <PackagingEditor row={draft} isNew={originalId === null} onClose={() => setDraft(null)} />}
    </>
  );
}

export function PackagingEditor({ row, isNew, onClose }: { row: Packaging; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<Packaging>(row);
  const materialOpts: [string, string][] = db.materials
    .filter((m) => KEMAS_CATS.test(m.category))
    .map((m) => [m.code, `${m.code} — ${m.name}`]);
  const unitOf = (code: string) => db.materials.find((m) => m.code === code)?.unit ?? "pcs";

  function patchLine(i: number, patch: Partial<PackagingLine>) {
    setDraft({ ...draft, lines: draft.lines.map((l, j) => j === i ? { ...l, ...patch } : l) });
  }
  function save() {
    const err = packagingError(draft);
    if (err) return toast(err, "err");
    if (isNew && db.packagings.some((p) => p.id === draft.id.trim())) return toast("FPS code already exists", "err");
    if (draft.lines.some((l) => !l.materialCode)) return toast("Every component line needs a material", "err");
    store.saveMaster("packaging", {
      ...draft, id: draft.id.trim(), revisi: Number(draft.revisi) || 1,
      volumeMl: Number(draft.volumeMl) || 0, fillTolPct: Number(draft.fillTolPct) || 0,
    }, isNew, isNew ? null : row.id);
    toast("Packaging saved", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New packaging (FPS)" : `Edit packaging ${row.id}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        <Field label="FPS code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
        <Field label="Customer">
          <Select value={draft.customerId} onChange={(v) => setDraft({ ...draft, customerId: v })}
            options={[["", "— all customers —"], ...db.customers.map((c) => [c.id, c.name] as [string, string])]} />
        </Field>
        <Field label="Product name"><TextInput value={draft.productName} onChange={(e) => setDraft({ ...draft, productName: e.target.value })} /></Field>
        <Field label="Netto (mL)"><TextInput type="number" step="0.1" value={draft.volumeMl} onChange={(e) => setDraft({ ...draft, volumeMl: Number(e.target.value) })} /></Field>
        <Field label="Revision" hint="1–99"><TextInput type="number" value={draft.revisi} onChange={(e) => setDraft({ ...draft, revisi: Number(e.target.value) })} /></Field>
        <Field label="Fill tolerance (±%)"><TextInput type="number" step="0.1" value={draft.fillTolPct} onChange={(e) => setDraft({ ...draft, fillTolPct: Number(e.target.value) })} /></Field>
        <Field label="Fill min (mL)">
          <TextInput type="number" step="0.1" value={draft.fillMinMl ?? ""} onChange={(e) => setDraft({ ...draft, fillMinMl: e.target.value === "" ? null : Number(e.target.value) })} />
        </Field>
        <Field label="Fill max (mL)">
          <TextInput type="number" step="0.1" value={draft.fillMaxMl ?? ""} onChange={(e) => setDraft({ ...draft, fillMaxMl: e.target.value === "" ? null : Number(e.target.value) })} />
        </Field>
        <Field label="Storage temperature"><TextInput value={draft.storageTemp} onChange={(e) => setDraft({ ...draft, storageTemp: e.target.value })} /></Field>
        <Field label="Mbox quantity"><TextInput type="number" value={draft.mboxQty} onChange={(e) => setDraft({ ...draft, mboxQty: Number(e.target.value) })} /></Field>
        <Field label="Inkjet syntax"><TextInput value={draft.inkjetSyntax} onChange={(e) => setDraft({ ...draft, inkjetSyntax: e.target.value })} /></Field>
      </div>

      <div className="form-grid">
        <Field label="Variants (comma separated)">
          <TextArea rows={2} value={draft.variants.join(", ")} onChange={(e) => setDraft({ ...draft, variants: splitList(e.target.value) })} />
        </Field>
        <Field label="Container components (comma separated)">
          <TextArea rows={2} value={draft.container.join(", ")} onChange={(e) => setDraft({ ...draft, container: splitList(e.target.value) })} />
        </Field>
        <Field label="Machines (comma separated)">
          <TextArea rows={2} value={draft.machines.join(", ")} onChange={(e) => setDraft({ ...draft, machines: splitList(e.target.value) })} />
        </Field>
        <Field label="Packing steps" hint="one per line: step | parameter">
          <TextArea rows={3} value={draft.steps.map((s) => `${s.step} | ${s.param}`).join("\n")}
            onChange={(e) => setDraft({
              ...draft,
              steps: e.target.value.split("\n").map((line) => {
                const [step, ...rest] = line.split("|");
                return { step: step.trim(), param: rest.join("|").trim() };
              }).filter((s) => s.step),
            })} />
        </Field>
      </div>

      <h4 style={{ margin: "14px 0 6px" }}>Composition (kemas)</h4>
      {draft.lines.map((l, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
          <div style={{ flex: 3 }}>
            <ComboBox options={materialOpts} value={l.materialCode} onChange={(v) => patchLine(i, { materialCode: v })} />
          </div>
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" value={l.qty}
            onChange={(e) => patchLine(i, { qty: Number(e.target.value) })} />
          <span className="hint" style={{ width: 34 }}>{unitOf(l.materialCode)}</span>
          <Select style={{ flex: 1 }} value={l.supportedBy}
            onChange={(v) => patchLine(i, { supportedBy: v as PackagingLine["supportedBy"] })}
            options={[["Astoria", "Astoria"], ["Customer", "Customer"]]} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={l.note} onChange={(e) => patchLine(i, { note: e.target.value })} />
          <Btn onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => setDraft({ ...draft, lines: [...draft.lines, { materialCode: "", qty: 1, supportedBy: "Customer", note: "" }] })}>+ Add component</Btn>

      <Field label="Notes"><TextArea rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
    </Modal>
  );
}
