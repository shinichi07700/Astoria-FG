import { useMemo, useState } from "react";
import type { Brand, Customer, Supplier } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, DataTable, Field, Modal, PageHead, Select, TextInput, Tag,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { partyError } from "./validate";

const SUP_CATS: [string, string][] = [
  ["RM-INT", "Raw material (local)"],
  ["RM-EXT", "Raw material (import)"],
  ["PKG-INT", "Packaging (local)"],
  ["PKG-EXT", "Packaging (import)"],
  ["AUX", "Auxiliary"],
  ["JASA", "Service"],
];

function actionButtons(can: boolean, onEdit: () => void, onDelete: () => void) {
  return can ? (
    <div className="btn-row">
      <Btn onClick={onEdit}>Edit</Btn>
      <Btn variant="danger" onClick={onDelete}>Delete</Btn>
    </div>
  ) : <span className="hint">Read only</span>;
}

/* ---------- customers ---------- */
const emptyCustomer = (): Customer => ({ id: "", name: "", address: "", pic: "", contact: "", terms: "Net 30" });

export function CustomersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("customers");
  const [draft, setDraft] = useState<Customer | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.customers.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.customers]);

  const cols: Col<Customer>[] = [
    { label: "Code", render: (c) => c.id },
    { label: "Customer", render: (c) => c.name },
    { label: "PIC", render: (c) => c.pic },
    { label: "Contact", render: (c) => c.contact },
    { label: "Terms", render: (c) => c.terms },
    {
      label: "Actions",
      render: (c) => actionButtons(can, () => { setDraft({ ...c }); setOriginalId(c.id); }, () =>
        confirm(`Delete customer ${c.id}? BOMs keep their text reference.`, () => {
          store.deleteMaster("customer", c.id); toast("Customer deleted", "ok");
        }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.customers, originalId === null);
    if (err) return toast(err, "err");
    store.saveMaster("customer", {
      ...draft, id: draft.id.trim(), name: draft.name.trim(),
    }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Customer saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Customer" sub={`${db.customers.length} customers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyCustomer()); setOriginalId(null); }}>New customer</Btn> : undefined} />
      <Card title="Customers" tight>
        <DataTable cols={cols} rows={sorted} getKey={(c) => c.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New customer"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Customer code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- brands ---------- */
const emptyBrand = (): Brand => ({ id: "", name: "", customerId: "" });

export function BrandsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("brands");
  const [draft, setDraft] = useState<Brand | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.brands.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.brands]);
  const custName = (id: string) => db.customers.find((c) => c.id === id)?.name ?? id;

  const cols: Col<Brand>[] = [
    { label: "Code", render: (b) => b.id },
    { label: "Brand", render: (b) => b.name },
    { label: "Customer", render: (b) => custName(b.customerId) },
    {
      label: "Actions",
      render: (b) => actionButtons(can, () => { setDraft({ ...b }); setOriginalId(b.id); }, () =>
        confirm(`Delete brand ${b.id}?`, () => { store.deleteMaster("brand", b.id); toast("Brand deleted", "ok"); }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.brands, originalId === null);
    if (err) return toast(err, "err");
    if (!draft.customerId) return toast("Customer is required", "err");
    store.saveMaster("brand", { ...draft, id: draft.id.trim(), name: draft.name.trim() }, originalId === null, originalId);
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
            <Field label="Brand code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Brand name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Customer">
              <Select value={draft.customerId} onChange={(v) => setDraft({ ...draft, customerId: v })}
                options={[["", "— select customer —"], ...db.customers.map((c) => [c.id, `${c.id} — ${c.name}`] as [string, string])]} />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- suppliers ---------- */
const emptySupplier = (): Supplier => ({
  id: "", name: "", address: "", pic: "", contact: "", terms: "Net 30", category: "RM-INT",
});

export function SuppliersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("suppliers");
  const [draft, setDraft] = useState<Supplier | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.suppliers.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.suppliers]);
  const matCount = (id: string) =>
    db.materials.filter((m) => m.supplierId === id || m.supplierLinks.some((l) => l.supplierId === id)).length;

  const cols: Col<Supplier>[] = [
    { label: "Code", render: (s) => s.id },
    { label: "Supplier", render: (s) => s.name },
    { label: "Category", render: (s) => <Tag>{s.category || "—"}</Tag> },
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
    setDraft(null); setOriginalId(null); toast("Supplier saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Supplier" sub={`${db.suppliers.length} suppliers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptySupplier()); setOriginalId(null); }}>New supplier</Btn> : undefined} />
      <Card title="Suppliers" tight>
        <DataTable cols={cols} rows={sorted} getKey={(s) => s.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New supplier"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Supplier code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Category"><Select value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} options={SUP_CATS} /></Field>
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
