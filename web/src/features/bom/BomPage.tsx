import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { Bom, BomItem, Fg } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, StatusPill, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printBom } from "./print";
import { brandCustomerIds } from "../../lib/brandOptions";

function emptyItem(): BomItem {
  return {
    section: "FORMULA", materialCode: "", qtyPerUnit: 0, qtyPerBatch: 0, unit: "gr",
    supportedBy: "Astoria", lossPct: 0, pct: 0, note: "",
  };
}

function emptyBom(): Bom {
  return {
    id: "", noBom: "", fgId: "", revision: 0, mulaiBerlaku: Engine.todayISO(),
    customer: "", noCustomer: "", bulkCode: "", batchSize: "100 L", batchYield: 1000,
    status: "Draft", formulaId: "", packagingId: "", customerId: "", items: [],
  };
}

export function BomPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.isAdmin() || rbac.canPlan() || rbac.canEditMaster("formulas");
  const [editor, setEditor] = useState<{ row: Bom; isNew: boolean } | null>(null);
  const rows = db.boms.slice().sort((a, b) => b.noBom.localeCompare(a.noBom));
  const fgOf = (bom: Bom) => db.fgs.find((f) => f.id === bom.fgId);

  const cols: Col<Bom>[] = [
    { label: "BOM number", render: (b) => <b>{b.noBom}</b> },
    { label: "F/G", render: (b) => fgOf(b)?.kodeFG ?? b.fgId },
    { label: "Product", render: (b) => fgOf(b)?.deskripsi ?? "—" },
    { label: "Rev", render: (b) => String(b.revision) },
    { label: "Status", render: (b) => <StatusPill status={b.status} /> },
    { label: "Effective", render: (b) => b.mulaiBerlaku || "—" },
    { label: "Batch", render: (b) => `${b.batchSize || "—"} → ${b.batchYield} pcs` },
    { label: "Lines", render: (b) => <Tag>{b.items.length}</Tag> },
    {
      label: "Actions",
      render: (b) => (
        <div className="btn-row">
          <Btn onClick={() => printBom(b, db)}>Print</Btn>
          {can && <Btn onClick={() => setEditor({ row: { ...b, items: b.items.map((i) => ({ ...i })) }, isNew: false })}>Edit</Btn>}
          {can && <Btn variant="danger" onClick={() => confirm(`Delete BOM ${b.noBom}?`, () => {
            store.deleteBOM(b.id); toast("BOM deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Bill of Material" sub={`${db.boms.length} BOM documents`}
        actions={can ? <Btn variant="primary" onClick={() => setEditor({ row: emptyBom(), isNew: true })}>New BOM</Btn> : undefined} />
      <Card title="BOM documents" tight>
        <DataTable cols={cols} rows={rows} getKey={(b) => b.id} emptyText="No BOM documents yet." />
      </Card>
      {editor && <BomEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
    </>
  );
}

export function BomEditor({ row, isNew, onClose }: { row: Bom; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<Bom>(row);
  const fgOpts: [string, string][] = db.fgs.map((f) => [f.id, `${f.kodeFG || f.id} — ${f.deskripsi}`]);
  const matOpts: [string, string][] = db.materials.map((m) => [m.code, `${m.code} — ${m.name}`]);
  const material = (code: string) => db.materials.find((m) => m.code === code);

  function pickFg(fgId: string) {
    const fg: Fg | undefined = db.fgs.find((f) => f.id === fgId);
    const brand = db.brands.find((b) => b.id === fg?.brandId);
    const customer = db.customers.find((c) => brand && brandCustomerIds(brand).includes(c.id));
    setDraft({
      ...draft, fgId,
      customer: customer?.name ?? draft.customer,
      formulaId: fg?.formulaId || fg?.ffs || "",
      packagingId: fg?.packagingId || fg?.fps || "",
      customerId: customer?.id ?? draft.customerId,
      noBom: draft.noBom || Engine.noBom(store.nextSeq("bom"), draft.noCustomer || "000", Engine.todayISO()),
    });
  }
  function patchItem(i: number, patch: Partial<BomItem>) {
    setDraft({ ...draft, items: draft.items.map((it, j) => j === i ? { ...it, ...patch } : it) });
  }
  function pickMaterial(i: number, code: string) {
    const m = material(code);
    patchItem(i, {
      materialCode: code,
      unit: m?.unit ?? "pcs",
      supportedBy: draft.items[i].section === "KEMAS" && m?.supplier === "Customer" ? "Customer" : "Astoria",
    });
  }

  function save() {
    if (!draft.fgId) return toast("F/G is required", "err");
    if (!draft.noBom.trim()) return toast("BOM number is required", "err");
    if (!draft.items.length) return toast("Add at least one BOM line", "err");
    if (draft.items.some((i) => !i.materialCode)) return toast("Every BOM line needs a material", "err");
    const id = isNew ? `BOM-${Engine.pad(store.nextSeq("bom"), 4)}` : draft.id;
    store.saveBOM({
      ...draft, id, noBom: draft.noBom.trim(),
      revision: Number(draft.revision) || 0, batchYield: Number(draft.batchYield) || 0,
      items: draft.items.map((it) => ({
        ...it, qtyPerUnit: Number(it.qtyPerUnit) || 0,
        qtyPerBatch: Number(it.qtyPerBatch) || 0, lossPct: Number(it.lossPct) || 0,
      })),
    }, isNew);
    toast("BOM saved", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New BOM" : `Edit BOM ${row.noBom}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        <Field label="BOM number" hint="format 01/020/BoM/VII/2026"><TextInput value={draft.noBom} onChange={(e) => setDraft({ ...draft, noBom: e.target.value })} /></Field>
        <Field label="F/G">
          <ComboBox options={[["", "— select F/G —"], ...fgOpts]} value={draft.fgId} onChange={pickFg} />
        </Field>
        <Field label="Customer"><TextInput value={draft.customer} onChange={(e) => setDraft({ ...draft, customer: e.target.value })} /></Field>
        <Field label="No. customer"><TextInput value={draft.noCustomer} onChange={(e) => setDraft({ ...draft, noCustomer: e.target.value })} /></Field>
        <Field label="Bulk code"><TextInput value={draft.bulkCode} onChange={(e) => setDraft({ ...draft, bulkCode: e.target.value })} /></Field>
        <Field label="Batch size"><TextInput value={draft.batchSize} onChange={(e) => setDraft({ ...draft, batchSize: e.target.value })} /></Field>
        <Field label="Batch yield (pcs)"><TextInput type="number" value={draft.batchYield} onChange={(e) => setDraft({ ...draft, batchYield: Number(e.target.value) })} /></Field>
        <Field label="Revision"><TextInput type="number" value={draft.revision} onChange={(e) => setDraft({ ...draft, revision: Number(e.target.value) })} /></Field>
        <Field label="Effective date"><TextInput type="date" value={draft.mulaiBerlaku} onChange={(e) => setDraft({ ...draft, mulaiBerlaku: e.target.value })} /></Field>
        <Field label="Status">
          <Select value={draft.status} onChange={(v) => setDraft({ ...draft, status: v })}
            options={[["Draft", "Draft"], ["Approved", "Approved"], ["Obsolete", "Obsolete"]]} />
        </Field>
      </div>

      <h4 style={{ margin: "14px 0 6px" }}>BOM lines <span className="hint">per-unit and per-batch quantities</span></h4>
      {draft.items.map((it, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
          <Select style={{ width: 96 }} value={it.section}
            onChange={(v) => patchItem(i, { section: v as BomItem["section"] })}
            options={[["FORMULA", "Formula"], ["KEMAS", "Kemas"]]} />
          <div style={{ flex: 3 }}>
            <ComboBox options={matOpts} value={it.materialCode} onChange={(v) => pickMaterial(i, v)} />
          </div>
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" title="Qty per unit" value={it.qtyPerUnit}
            onChange={(e) => patchItem(i, { qtyPerUnit: Number(e.target.value) })} />
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" title="Qty per batch" value={it.qtyPerBatch}
            onChange={(e) => patchItem(i, { qtyPerBatch: Number(e.target.value) })} />
          <span className="hint" style={{ width: 30 }}>{it.unit}</span>
          <Select style={{ width: 96 }} value={it.supportedBy}
            onChange={(v) => patchItem(i, { supportedBy: v })}
            options={[["Astoria", "Astoria"], ["Customer", "Customer"]]} />
          <TextInput style={{ flex: 1 }} type="number" title="Loss %" value={it.lossPct}
            onChange={(e) => patchItem(i, { lossPct: Number(e.target.value) })} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={it.note}
            onChange={(e) => patchItem(i, { note: e.target.value })} />
          <Btn onClick={() => setDraft({ ...draft, items: draft.items.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <div className="btn-row">
        <Btn onClick={() => setDraft({ ...draft, items: [...draft.items, emptyItem()] })}>+ Add line</Btn>
        <Btn onClick={() => setDraft({ ...draft, items: [...draft.items, { ...emptyItem(), section: "KEMAS", unit: "pcs" }] })}>+ Add kemas line</Btn>
      </div>
      <p className="hint">Automatic formula explosion (BJ, batch scaling) is part of the PPIC netting plan; Plan 2 edits BOM quantities directly.</p>
    </Modal>
  );
}
