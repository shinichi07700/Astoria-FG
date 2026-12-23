import { useState } from "react";
import type { Brand, Customer, Formulator, SalesRep, Supplier } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, CheckRow, Chip, DataTable, Field, Modal, PageHead, Select, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { MATERIAL_TABS, ORIGIN_OPTIONS, categoryFor, categoryOptionsFor, defaultCategoryForTab, materialCategoryLabel, materialTabFor, originForCategory, type MaterialOrigin, type MaterialTabId } from "../../lib/categories";
import { joinSalesNames, nextSalesCode, salesDisplay, sortSalesIds } from "../../lib/salesOptions";
import { brandCustomerIds, brandsForCustomer } from "../../lib/brandOptions";
import { deriveBrandCode, explainBrandCode, reviewBrandCode } from "../../lib/brandCode";
import { nextCustomerCode, nextFormulatorCode, nextSupplierCode, partyError } from "./validate";

function actionButtons(can: boolean, onEdit: () => void, onDelete: () => void) {
  return can ? (
    <div className="btn-row">
      <Btn onClick={onEdit}>Edit</Btn>
      <Btn variant="danger" onClick={onDelete}>Delete</Btn>
    </div>
  ) : <span className="hint">Read only</span>;
}

/* ---------- customers ---------- */
const emptyCustomer = (id = ""): Customer => ({ id, name: "", address: "", pic: "", contact: "", email: "", sales: "", salesIds: [], terms: "Net 30" });

export function CustomersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("customers");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Customer | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = db.customers.slice().sort((a, b) => a.id.localeCompare(b.id));
  const salesReps = db.salesReps.slice().sort((a, b) => a.id.localeCompare(b.id));
  const needle = q.trim().toLowerCase();
  const customerBrands = (id: string) => brandsForCustomer(db.brands, id);
  const filtered = sorted.filter((c) => !needle || [
    c.id, c.name, c.address, c.pic, c.contact, c.email, salesDisplay(c, salesReps), c.terms,
    customerBrands(c.id).map((b) => `${b.id} ${b.name}`).join(" "),
  ].join(" ").toLowerCase().includes(needle));

  const cols: Col<Customer>[] = [
    { label: "Code", render: (c) => c.id },
    { label: "Customer", render: (c) => c.name },
    { label: "Brands", render: (c) => {
      const owned = customerBrands(c.id);
      return owned.length
        ? <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>{owned.map((b) => <Tag key={b.id}>{b.id}</Tag>)}</span>
        : <span className="hint">—</span>;
    } },
    { label: "PIC", render: (c) => c.pic },
    { label: "Contact", render: (c) => c.contact },
    { label: "Email", render: (c) => c.email || "-" },
    { label: "Sales", render: (c) => salesDisplay(c, salesReps) || "-" },
    { label: "Terms", render: (c) => c.terms },
    {
      label: "Actions",
      render: (c) => actionButtons(can, () => { setDraft({ ...c, salesIds: [...(c.salesIds ?? [])] }); setOriginalId(c.id); }, () =>
        confirm(`Delete customer ${c.id}? BOMs keep their text reference.`, () => {
          store.deleteMaster("customer", c.id); toast("Customer deleted", "ok");
        }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.customers, originalId === null);
    if (err) return toast(err, "err");
    const salesIds = sortSalesIds(draft.salesIds ?? [], salesReps);
    const sales = joinSalesNames(salesIds.map((id) => salesReps.find((r) => r.id === id)?.name ?? ""));
    store.saveMaster("customer", {
      ...draft, id: draft.id.trim(), name: draft.name.trim(), pic: draft.pic.trim(),
      contact: draft.contact.trim(), email: draft.email.trim(), sales, salesIds,
      terms: draft.terms.trim(), address: draft.address.trim(),
    }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Customer saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Customer" sub={`${db.customers.length} customers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyCustomer(nextCustomerCode(db.customers.map((c) => c.id)))); setOriginalId(null); }}>New customer</Btn> : undefined} />
      <Card title="Customers"
        actions={<TextInput placeholder="Search code, name, PIC, email, sales or brand…" value={q} onChange={(e) => setQ(e.target.value)} />} tight>
        <DataTable cols={cols} rows={filtered} getKey={(c) => c.id} emptyText="No customers match." />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New customer"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Customer code" hint={originalId === null ? "Generated automatically" : undefined}>
              <TextInput value={draft.id} disabled={originalId === null} readOnly={originalId === null}
                onChange={(e) => setDraft({ ...draft, id: e.target.value })} />
            </Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Email"><TextInput value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field>
            <Field label="Sales" hint="Select one or more sales reps">
              <SalesPicker value={draft.salesIds} reps={salesReps}
                onChange={(salesIds) => setDraft({ ...draft, salesIds })} />
            </Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

function SalesPicker(props: { value: string[]; reps: SalesRep[]; onChange(ids: string[]): void }) {
  const [open, setOpen] = useState(false);
  const selected = sortSalesIds(props.value ?? [], props.reps);
  const byId = new Map(props.reps.map((r) => [r.id, r]));
  const options = props.reps.filter((r) => r.active || selected.includes(r.id));
  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    props.onChange(sortSalesIds(next, props.reps));
  };
  return (
    <>
      <button type="button" className="input"
        style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", textAlign: "left", cursor: "pointer", minHeight: 34 }}
        onClick={() => setOpen((o) => !o)}>
        {selected.length === 0
          ? <span className="hint">— select sales —</span>
          : selected.map((id) => {
            const rep = byId.get(id);
            return <Tag key={id}>{rep?.name || id}{rep && !rep.active ? " (inactive)" : ""}</Tag>;
          })}
      </button>
      {open && (
        <div style={{ border: "1px solid var(--line-strong)", borderRadius: 8, padding: 6, maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2, background: "var(--card)" }}>
          {options.length === 0 && <span className="hint">No active sales reps — add one in Master Sales.</span>}
          {options.map((r) => (
            <label key={r.id} className="check-row" style={{ marginBottom: 0, padding: "2px 4px" }}>
              <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
              <span>{r.name}{!r.active ? " (inactive)" : ""}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------- sales reps ---------- */
const emptySalesRep = (id = ""): SalesRep => ({ id, name: "", active: true });

export function SalesPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const can = rbac.canEditMaster("sales");
  const [draft, setDraft] = useState<SalesRep | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = db.salesReps.slice().sort((a, b) => a.id.localeCompare(b.id));
  const custCount = (id: string) => db.customers.filter((c) => (c.salesIds ?? []).includes(id)).length;

  const cols: Col<SalesRep>[] = [
    { label: "Code", render: (s) => s.id },
    { label: "Sales name", render: (s) => s.name },
    { label: "Status", render: (s) => s.active !== false ? <Tag>Active</Tag> : <span className="hint">Inactive</span> },
    { label: "Customers", cls: "num", render: (s) => String(custCount(s.id)) },
    {
      label: "Actions",
      render: (s) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...s, active: s.active !== false }); setOriginalId(s.id); }}>Edit</Btn>
          <Btn onClick={() => toggleActive(s)}>{s.active !== false ? "Deactivate" : "Activate"}</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  function toggleActive(s: SalesRep) {
    const active = s.active === false;
    store.saveMaster("sales", { ...s, active }, false, s.id);
    toast(active ? "Sales rep activated" : "Sales rep deactivated", "ok");
  }

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.salesReps, originalId === null);
    if (err) return toast(err, "err");
    const name = draft.name.trim();
    if (db.salesReps.some((s) => s.id !== originalId && s.name.trim().toLowerCase() === name.toLowerCase())) {
      return toast("Sales name already exists", "err");
    }
    store.saveMaster("sales", { ...draft, id: draft.id.trim(), name, active: draft.active !== false }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Sales rep saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Sales" sub={`${db.salesReps.length} sales reps`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptySalesRep(nextSalesCode(db.salesReps.map((s) => s.id)))); setOriginalId(null); }}>New sales</Btn> : undefined} />
      <Card title="Sales reps" tight>
        <DataTable cols={cols} rows={sorted} getKey={(s) => s.id} emptyText="No sales reps yet." />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New sales rep"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Sales code" hint={originalId === null ? "Generated automatically" : "Linked by code to customers"}>
              <TextInput value={draft.id} disabled readOnly />
            </Field>
            <Field label="Sales name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Status">
              <CheckRow label="Active — available for new customer selection" checked={draft.active !== false}
                onChange={(active) => setDraft({ ...draft, active })} />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- formulators ---------- */
const emptyFormulator = (id = ""): Formulator => ({ id, name: "", active: true });

export function FormulatorsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const can = rbac.canEditMaster("formulators");
  const [draft, setDraft] = useState<Formulator | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = db.formulators.slice().sort((a, b) => a.id.localeCompare(b.id));
  const formulaCount = (id: string) => db.formulas.filter((f) => f.formulatorId === id).length;

  const cols: Col<Formulator>[] = [
    { label: "Code", render: (f) => f.id },
    { label: "Formulator name", render: (f) => f.name },
    { label: "Status", render: (f) => f.active !== false ? <Tag>Active</Tag> : <span className="hint">Inactive</span> },
    { label: "Formulas", cls: "num", render: (f) => String(formulaCount(f.id)) },
    {
      label: "Actions",
      render: (f) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...f, active: f.active !== false }); setOriginalId(f.id); }}>Edit</Btn>
          <Btn onClick={() => toggleActive(f)}>{f.active !== false ? "Deactivate" : "Activate"}</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  function toggleActive(f: Formulator) {
    const active = f.active === false;
    store.saveMaster("formulator", { ...f, active }, false, f.id);
    toast(active ? "Formulator activated" : "Formulator deactivated", "ok");
  }

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.formulators, originalId === null);
    if (err) return toast(err, "err");
    const name = draft.name.trim();
    if (db.formulators.some((f) => f.id !== originalId && f.name.trim().toLowerCase() === name.toLowerCase())) {
      return toast("Formulator name already exists", "err");
    }
    store.saveMaster("formulator", { ...draft, id: draft.id.trim(), name, active: draft.active !== false }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Formulator saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Formulator" sub={`${db.formulators.length} formulators`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyFormulator(nextFormulatorCode(db.formulators.map((f) => f.id)))); setOriginalId(null); }}>New formulator</Btn> : undefined} />
      <Card title="Formulators" tight>
        <DataTable cols={cols} rows={sorted} getKey={(f) => f.id} emptyText="No formulators yet." />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New formulator"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Formulator code" hint={originalId === null ? "Generated automatically" : "Linked by code to formulas"}>
              <TextInput value={draft.id} disabled readOnly />
            </Field>
            <Field label="Formulator name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Status">
              <CheckRow label="Active — available for new formula selection" checked={draft.active !== false}
                onChange={(active) => setDraft({ ...draft, active })} />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- brands ---------- */
const emptyBrand = (): Brand => ({ id: "", name: "", customerId: "", customerIds: [] });

export function BrandsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("brands");
  const [draft, setDraft] = useState<Brand | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = db.brands.slice().sort((a, b) => a.id.localeCompare(b.id));
  const customers = db.customers.slice().sort((a, b) => a.id.localeCompare(b.id));
  const custName = (id: string) => db.customers.find((c) => c.id === id)?.name ?? id;

  const cols: Col<Brand>[] = [
    { label: "Code", render: (b) => b.id },
    { label: "Brand", render: (b) => b.name },
    { label: "Customers", render: (b) => brandCustomerIds(b).map(custName).join("; ") || "—" },
    {
      label: "Actions",
      render: (b) => actionButtons(can, () => {
        const customerIds = brandCustomerIds(b);
        setDraft({ ...b, customerIds, customerId: customerIds[0] ?? "" });
        setOriginalId(b.id);
      }, () =>
        confirm(`Delete brand ${b.id}?`, () => { store.deleteMaster("brand", b.id); toast("Brand deleted", "ok"); }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const taken = db.brands.map((b) => b.id);
    const id = originalId === null ? deriveBrandCode(draft.name, taken) : draft.id.trim();
    if (!draft.name.trim()) return toast("Brand name is required", "err");
    if (!id) return toast("Brand name must contain letters", "err");
    const err = partyError({ ...draft, id }, db.brands, originalId === null);
    if (err) return toast(err, "err");
    const customerIds = [...new Set(draft.customerIds ?? [])].filter(Boolean).sort((a, b) => a.localeCompare(b));
    if (!customerIds.length) return toast("Select at least one customer", "err");
    store.saveMaster("brand", {
      ...draft, id, name: draft.name.trim(),
      customerIds, customerId: customerIds[0],
    }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Brand saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Brand" sub={`${db.brands.length} brands`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyBrand()); setOriginalId(null); }}>New brand</Btn> : undefined} />
      <Card title="Brands" tight>
        <DataTable cols={cols} rows={sorted} getKey={(b) => b.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New brand"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Brand code" hint={originalId === null ? "Auto-generated from the name (3 letters)" : undefined}>
              <TextInput value={draft.id} disabled={originalId === null} readOnly={originalId === null}
                onChange={(e) => setDraft({ ...draft, id: e.target.value })} />
            </Field>
            <Field label="Brand name">
              <TextInput value={draft.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setDraft({
                    ...draft, name,
                    id: originalId === null ? deriveBrandCode(name, db.brands.map((b) => b.id)) : draft.id,
                  });
                }} />
            </Field>
            <Field label="Customers" hint="Select one or more — shared brands split orders across customer entities">
              <CustomerPicker value={draft.customerIds ?? []} customers={customers}
                onChange={(customerIds) => setDraft({ ...draft, customerIds, customerId: customerIds[0] ?? "" })} />
            </Field>
          </div>
          {draft.id.length === 3 && (() => {
            const review = reviewBrandCode(draft.id);
            const origin = originalId === null ? explainBrandCode(draft.name, db.brands.map((b) => b.id)) : null;
            const tone = review.tone === "good" ? { color: "#067647", bg: "#ecfdf3" }
              : review.tone === "ok" ? { color: "#b54708", bg: "#fffaeb" }
              : { color: "#b42318", bg: "#fef3f2" };
            return (
              <div className="card" style={{ marginTop: 12, background: "#fbf7f2" }}>
                <div className="card-body">
                  <div><b>Brand code preview</b></div>
                  <div style={{ fontSize: 20, letterSpacing: 1, margin: "6px 0" }}>{draft.id}</div>
                  {origin?.detail && (
                    <div style={{ fontSize: 13, marginBottom: 6 }}>
                      <span className="hint">How it was generated: </span>{origin.detail}
                    </div>
                  )}
                  {origin && origin.skipped.length > 0 && (
                    <div className="hint" style={{ marginBottom: 6 }}>
                      Skipped because already in use: {origin.skipped.map((s) => s.code).join(", ")}
                    </div>
                  )}
                  <div style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, fontWeight: 600, color: tone.color, background: tone.bg }}>
                    {review.label}
                  </div>
                  <div className="hint" style={{ marginTop: 4 }}>{review.note}</div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </>
  );
}

function CustomerPicker(props: { value: string[]; customers: Customer[]; onChange(ids: string[]): void }) {
  const [open, setOpen] = useState(false);
  const selected = props.value;
  const byId = new Map(props.customers.map((c) => [c.id, c]));
  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    props.onChange(next.sort((a, b) => a.localeCompare(b)));
  };
  return (
    <>
      <button type="button" className="input"
        style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", textAlign: "left", cursor: "pointer", minHeight: 34 }}
        onClick={() => setOpen((o) => !o)}>
        {selected.length === 0
          ? <span className="hint">— select customers —</span>
          : selected.map((id) => <Tag key={id}>{byId.get(id)?.name || id}</Tag>)}
      </button>
      {open && (
        <div style={{ border: "1px solid var(--line-strong)", borderRadius: 8, padding: 6, maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2, background: "var(--card)" }}>
          {props.customers.map((c) => (
            <label key={c.id} className="check-row" style={{ marginBottom: 0, padding: "2px 4px" }}>
              <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
              <span>{c.id} — {c.name}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------- suppliers ---------- */
const emptySupplier = (category: string, id = ""): Supplier => ({
  id, name: "", address: "", pic: "", contact: "", terms: "Net 30", category,
});

export function SuppliersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("suppliers");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<MaterialTabId>("rm");
  const [draft, setDraft] = useState<Supplier | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const matCount = (id: string) =>
    db.materials.filter((m) => m.supplierId === id || m.supplierLinks.some((l) => l.supplierId === id)).length;
  const linkedMaterials = draft
    ? db.materials.flatMap((m) => {
      const link = m.supplierLinks.find((l) => l.supplierId === draft.id);
      if (link) return [{ m, moq: link.moq, leadDays: link.leadDays }];
      if (m.supplierId === draft.id) return [{ m, moq: m.moq, leadDays: m.leadDays }];
      return [];
    }).sort((a, b) => a.m.code.localeCompare(b.m.code))
    : [];
  const needle = q.trim().toLowerCase();
  const tabs: { id: MaterialTabId; label: string }[] = [
    ...MATERIAL_TABS,
    ...(db.suppliers.some((s) => materialTabFor(s.category) === "other") ? [{ id: "other" as const, label: "Other" }] : []),
  ];
  const countFor = (id: MaterialTabId) => db.suppliers.filter((s) => materialTabFor(s.category) === id).length;
  const activeTabLabel = tabs.find((t) => t.id === tab)?.label ?? "Supplier";
  const sorted = db.suppliers.filter((s) =>
    materialTabFor(s.category) === tab
    && (!needle || s.id.toLowerCase().includes(needle) || s.name.toLowerCase().includes(needle) || s.pic.toLowerCase().includes(needle)),
  ).slice().sort((a, b) => a.id.localeCompare(b.id));

  const cols: Col<Supplier>[] = [
    { label: "Code", render: (s) => s.id },
    { label: "Supplier", render: (s) => s.name },
    ...(tab === "premix" || tab === "sfg" || tab === "aux" ? [] : [
      { label: "Category", render: (s: Supplier) => <Tag>{materialCategoryLabel(s.category)}</Tag> },
    ]),
    { label: "PIC", render: (s) => s.pic },
    { label: "Contact", render: (s) => s.contact },
    { label: "Materials", render: (s) => String(matCount(s.id)) },
    {
      label: "Actions",
      render: (s) => actionButtons(can, () => { setDraft({ ...s }); setOriginalId(s.id); }, () =>
        confirm(`Delete supplier ${s.id}? Materials keep their text reference.`, () => {
          store.deleteMaster("supplier", s.id); toast("Supplier deleted", "ok");
        }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.suppliers, originalId === null);
    if (err) return toast(err, "err");
    store.saveMaster("supplier", { ...draft, id: draft.id.trim(), name: draft.name.trim() }, originalId === null, originalId);
    setTab(materialTabFor(draft.category));
    setDraft(null); setOriginalId(null); toast("Supplier saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Supplier" sub={`${db.suppliers.length} suppliers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptySupplier(defaultCategoryForTab(tab), nextSupplierCode(db.suppliers.map((s) => s.id)))); setOriginalId(null); }}>New supplier</Btn> : undefined} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {tabs.map((t) => (
          <Chip key={t.id} active={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label} ({countFor(t.id)})
          </Chip>
        ))}
      </div>
      <Card title={activeTabLabel}
        actions={<TextInput placeholder="Search code, name or PIC…" value={q} onChange={(e) => setQ(e.target.value)} />} tight>
        <DataTable cols={cols} rows={sorted} getKey={(s) => s.id} emptyText="No suppliers match." />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : `New ${activeTabLabel} supplier`} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Supplier code" hint={originalId === null ? "Generated automatically" : undefined}>
              <TextInput value={draft.id} disabled={originalId === null} readOnly={originalId === null}
                onChange={(e) => setDraft({ ...draft, id: e.target.value })} />
            </Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            {(materialTabFor(draft.category) === "rm" || materialTabFor(draft.category) === "pkg") ? (
              <Field label="Category" hint="Internal, external or import">
                <Select value={originForCategory(draft.category)} options={ORIGIN_OPTIONS}
                  onChange={(v) => setDraft({ ...draft, category: categoryFor(materialTabFor(draft.category), v as MaterialOrigin) })} />
              </Field>
            ) : materialTabFor(draft.category) === "other" ? (
              <Field label="Category">
                <Select value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} options={categoryOptionsFor(draft.category)} />
              </Field>
            ) : null}
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
          {originalId !== null && (
            <>
              <h4 style={{ margin: "14px 0 6px" }}>Linked materials <span className="hint">MOQ and lead time are set per material link in Master Material</span></h4>
              <div style={{ maxHeight: 220, overflowY: "auto" }}>
                <DataTable
                  cols={[
                    { label: "Code", render: (x) => x.m.code },
                    { label: "Material", render: (x) => x.m.name },
                    { label: "MOQ", cls: "num", render: (x) => String(x.moq) },
                    { label: "Lead time (days)", cls: "num", render: (x) => String(x.leadDays) },
                  ]}
                  rows={linkedMaterials}
                  getKey={(x) => x.m.code}
                  emptyText="No materials linked to this supplier."
                />
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
