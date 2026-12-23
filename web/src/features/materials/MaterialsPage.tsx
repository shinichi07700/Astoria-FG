import { useState } from "react";
import type { Material, SupplierLink } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, CheckRow, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import {
  MATERIAL_TABS, ORIGIN_OPTIONS, UOM_OPTIONS, categoryFor, defaultCategoryForTab,
  defaultUnitForCategory, materialCategoryLabel, materialTabFor, originForCategory,
  type MaterialOrigin, type MaterialTabId,
} from "../../lib/categories";
import {
  APPEARANCE_OPTIONS, parseAppearance, sediaanOptionsFor, toggleAppearance,
} from "../../lib/materialOptions";
import { pickActiveMaterialTab, writableCategoryOptions } from "./access";

const emptyMaterial = (category: string): Material => ({
  code: "", name: "", category, unit: defaultUnitForCategory(category), stockQty: 0, stocked: true,
  supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [],
  sediaan: "", appearance: "", remark: "",
});

export function MaterialsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<MaterialTabId>("rm");
  const [draft, setDraft] = useState<Material | null>(null);
  const [originalCode, setOriginalCode] = useState<string | null>(null);
  const supplierOpts: [string, string][] = db.suppliers.map((s) => [s.id, `${s.id} — ${s.name}`]);

  const needle = q.trim().toLowerCase();
  const visibleIds = rbac.visibleMaterialTabs();
  const tabs: { id: MaterialTabId; label: string }[] = [
    ...MATERIAL_TABS.filter((t) => visibleIds.includes(t.id)),
    ...(visibleIds.length > 0 && db.materials.some((m) => materialTabFor(m.category) === "other")
      ? [{ id: "other" as const, label: "Other" }] : []),
  ];
  const activeTab = pickActiveMaterialTab(tab, tabs.map((t) => t.id));
  const can = rbac.canWriteMaterialTab(activeTab);
  const countFor = (id: MaterialTabId) => db.materials.filter((m) => materialTabFor(m.category) === id).length;
  const visibleTotal = tabs.reduce((n, t) => n + countFor(t.id), 0);
  const activeTabLabel = tabs.find((t) => t.id === activeTab)?.label ?? "Material";
  const rows = db.materials.filter((m) =>
    materialTabFor(m.category) === activeTab
    && (!needle || m.code.toLowerCase().includes(needle) || m.name.toLowerCase().includes(needle)),
  ).slice().sort((a, b) => a.code.localeCompare(b.code));

  const cols: Col<Material>[] = [
    { label: "Code", render: (m) => m.code },
    { label: "Description", render: (m) => m.name },
    ...(activeTab === "premix" || activeTab === "sfg" || activeTab === "aux" ? [] : [
      { label: "Category", render: (m: Material) => <Tag>{materialCategoryLabel(m.category)}</Tag> },
    ]),
    { label: "Sediaan", render: (m) => m.sediaan || "—" },
    { label: "Appearance", render: (m) => m.appearance || "—" },
    { label: "Remark", render: (m) => m.remark || "—" },
    { label: "Unit", render: (m) => m.unit },
    { label: "On hand", cls: "num", render: (m) => <span style={{ color: m.stockQty <= 0 ? "#b3261e" : undefined }}>{m.stockQty}</span> },
    { label: "Stocked", render: (m) => m.stocked ? <Tag>Stocked</Tag> : <span className="hint">No</span> },
    {
      label: "Supplier",
      render: (m) => m.supplierLinks.length > 1
        ? `${m.supplier || m.supplierLinks[0].supplierId} +${m.supplierLinks.length - 1}`
        : (m.supplier || m.supplierLinks[0]?.supplierId || "—"),
    },
    {
      label: "Actions",
      render: (m) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...m, sediaan: m.sediaan ?? "", appearance: m.appearance ?? "", remark: m.remark ?? "", supplierLinks: m.supplierLinks.map((l) => ({ ...l })) }); setOriginalCode(m.code); }}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete material ${m.code}?`, () => {
            if (!store.deleteMaterial(m.code)) toast("Material is used in a BOM - cannot delete", "err");
            else toast("Material deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  function updateLink(i: number, patch: Partial<SupplierLink>) {
    if (!draft) return;
    const links = draft.supplierLinks.map((l, j) => j === i ? { ...l, ...patch } : l);
    setDraft({ ...draft, supplierLinks: links });
  }
  function addLink() {
    if (!draft) return;
    setDraft({ ...draft, supplierLinks: [...draft.supplierLinks, { supplierId: "", moq: 0, leadDays: 0 }] });
  }
  function removeLink(i: number) {
    if (!draft) return;
    setDraft({ ...draft, supplierLinks: draft.supplierLinks.filter((_, j) => j !== i) });
  }

  function save() {
    if (!draft) return;
    if (!rbac.canWriteMaterialTab(materialTabFor(draft.category))) {
      return toast("You do not have write permission for this material category", "err");
    }
    if (!draft.code.trim() || !draft.name.trim()) return toast("Item code and description are required", "err");
    if (!draft.unit) return toast("Unit of measure is required", "err");
    if (originalCode === null && db.materials.some((m) => m.code === draft.code.trim())) return toast("Item code already exists", "err");
    const primary = draft.supplierLinks[0];
    const supplier = primary ? db.suppliers.find((s) => s.id === primary.supplierId)?.name ?? "" : draft.supplier;
    store.saveMaterial({
      ...draft,
      code: draft.code.trim(), name: draft.name.trim(),
      supplier,
      supplierId: primary?.supplierId ?? "",
      moq: primary?.moq ?? 0,
      leadDays: primary?.leadDays ?? 0,
    }, originalCode === null, originalCode);
    setTab(materialTabFor(draft.category));
    setDraft(null); setOriginalCode(null); toast("Material saved", "ok");
  }

  const writableCats = writableCategoryOptions(rbac.perms, rbac.isAdmin());
  const otherCategoryOpts = (code: string): [string, string][] =>
    writableCats.some(([c]) => c === code) ? writableCats : [[code, code], ...writableCats];

  return (
    <>
      <PageHead title="Master Material" sub={`${visibleTotal} items`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyMaterial(defaultCategoryForTab(activeTab))); setOriginalCode(null); }}>New material</Btn> : undefined} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {tabs.map((t) => (
          <Chip key={t.id} active={activeTab === t.id} onClick={() => setTab(t.id)}>
            {t.label} ({countFor(t.id)})
          </Chip>
        ))}
      </div>
      <Card title={activeTabLabel}
        actions={<TextInput placeholder="Search code or description…" value={q} onChange={(e) => setQ(e.target.value)} />} tight>
        <DataTable cols={cols} rows={rows} getKey={(m) => m.code} emptyText="No materials match." />
      </Card>
      {draft && (
        <Modal wide title={originalCode ? `Edit ${originalCode}` : `New ${activeTabLabel}`} onClose={() => setDraft(null)}
          actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Item code"><TextInput value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></Field>
            <Field label="Description"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            {(materialTabFor(draft.category) === "rm" || materialTabFor(draft.category) === "pkg") ? (
              <Field label="Category" hint="Internal, external or import">
                <Select value={originForCategory(draft.category)} options={ORIGIN_OPTIONS}
                  onChange={(v) => {
                    const category = categoryFor(materialTabFor(draft.category), v as MaterialOrigin);
                    setDraft({
                      ...draft, category,
                      ...(originalCode === null ? { unit: defaultUnitForCategory(category) } : {}),
                    });
                  }} />
              </Field>
            ) : materialTabFor(draft.category) === "other" ? (
              <Field label="Category">
                <Select value={draft.category} options={otherCategoryOpts(draft.category)}
                  onChange={(v) => setDraft({
                    ...draft, category: v,
                    ...(originalCode === null ? { unit: defaultUnitForCategory(v) } : {}),
                  })} />
              </Field>
            ) : null}
            <Field label="Unit of measure">
              <Select value={draft.unit} onChange={(v) => setDraft({ ...draft, unit: v })}
                options={draft.unit
                  ? (UOM_OPTIONS.some(([u]) => u === draft.unit) ? UOM_OPTIONS : [[draft.unit, draft.unit], ...UOM_OPTIONS])
                  : [["", "— select UOM —"], ...UOM_OPTIONS]} />
            </Field>
            <Field label="Sediaan">
              <Select value={draft.sediaan} onChange={(v) => setDraft({ ...draft, sediaan: v })}
                options={sediaanOptionsFor(draft.sediaan)} />
            </Field>
            <Field label="Appearance" hint="Select one or more colours">
              <AppearancePicker value={draft.appearance} onChange={(v) => setDraft({ ...draft, appearance: v })} />
            </Field>
            <Field label="Remark">
              <TextInput value={draft.remark} onChange={(e) => setDraft({ ...draft, remark: e.target.value })} />
            </Field>
            <Field label="Stocked at warehouse">
              <CheckRow label="Track this item in stock" checked={draft.stocked} onChange={(v) => setDraft({ ...draft, stocked: v })} />
            </Field>
          </div>
          <h4 style={{ margin: "14px 0 6px" }}>Supplier links <span className="hint">first row = primary supplier</span></h4>
          {draft.supplierLinks.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginBottom: 4, alignItems: "center" }}>
              <span className="hint" style={{ flex: 2 }}>Supplier</span>
              <span className="hint" style={{ flex: 1 }}>MOQ (min order qty)</span>
              <span className="hint" style={{ flex: 1 }}>Lead time (days)</span>
              <span style={{ width: 30 }} />
            </div>
          )}
          {draft.supplierLinks.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <div style={{ flex: 2 }}>
                <ComboBox options={supplierOpts} value={l.supplierId} onChange={(v) => updateLink(i, { supplierId: v })} />
              </div>
              <TextInput style={{ flex: 1 }} type="number" aria-label="MOQ" placeholder="MOQ" value={l.moq}
                onChange={(e) => updateLink(i, { moq: Number(e.target.value) })} />
              <TextInput style={{ flex: 1 }} type="number" aria-label="Lead time (days)" placeholder="Lead days" value={l.leadDays}
                onChange={(e) => updateLink(i, { leadDays: Number(e.target.value) })} />
              <Btn onClick={() => removeLink(i)}>×</Btn>
            </div>
          ))}
          <Btn onClick={addLink}>+ Add supplier link</Btn>
        </Modal>
      )}
    </>
  );
}

function AppearancePicker(props: { value: string; onChange(v: string): void }) {
  const [open, setOpen] = useState(false);
  const selected = parseAppearance(props.value);
  const options = [...APPEARANCE_OPTIONS, ...selected.filter((v) => !APPEARANCE_OPTIONS.includes(v))];
  return (
    <>
      <button type="button" className="input"
        style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", textAlign: "left", cursor: "pointer", minHeight: 34 }}
        onClick={() => setOpen((o) => !o)}>
        {selected.length === 0
          ? <span className="hint">— select appearance —</span>
          : selected.map((c) => <Tag key={c}>{c}</Tag>)}
      </button>
      {open && (
        <div style={{ border: "1px solid var(--line-strong)", borderRadius: 8, padding: 6, maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2, background: "var(--card)" }}>
          {options.map((c) => (
            <label key={c} className="check-row" style={{ marginBottom: 0, padding: "2px 4px" }}>
              <input type="checkbox" checked={selected.includes(c)}
                onChange={() => props.onChange(toggleAppearance(props.value, c))} />
              <span>{c}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}
