import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Engine } from "../../lib/engine";
import { sortFgDescCompare } from "../../lib/store/createStore";
import type { CustomerPo, CustomerPoLine, SalesOrder } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, TextArea, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { SalesOrderEditor } from "./SalesOrderPage";

const newLine = (): CustomerPoLine => ({
  id: "", poId: "", lineNo: 0, fgId: "", kodeBarang: "", qty: 0, deliveryDate: "", note: "",
});

export function CustomerPoPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const canEdit = rbac.canEditCustomerPo();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<CustomerPo | null>(null);
  const [viewId, setViewId] = useState("");
  const [opening, setOpening] = useState<SalesOrder | null>(null);
  const viewing = store.customerPoById(viewId);
  const custName = (id: string) => db.customers.find((c) => c.id === id)?.name || id;
  const needle = q.trim().toLowerCase();
  const rows = db.customerPos.filter((p) => (!status || p.status === status)
    && (!needle || `${p.poNo} ${custName(p.customerId)} ${store.customerPoLinesFor(p.id)
      .map((l) => `${l.kodeBarang} ${db.fgs.find((f) => f.id === l.fgId)?.deskripsi || ""}`).join(" ")}`.toLowerCase().includes(needle)));

  function progress(po: CustomerPo): string {
    if (po.status === "Cancelled") return "Cancelled";
    const lines = store.customerPoLinesFor(po.id);
    const states = lines.map((l) => store.poLineProgress(l.id));
    if (states.length && states.every((s) => s === "Fully opened")) return "Fully opened";
    return states.some((s) => s !== "Not opened") ? "Partial" : "Not opened";
  }
  const cols: Col<CustomerPo>[] = [
    { label: "Customer PO No", cls: "mono", render: (p) => <b>{p.poNo}</b> },
    { label: "Customer", render: (p) => custName(p.customerId) },
    { label: "PO Date", cls: "mono", render: (p) => p.poDate || "-" },
    { label: "Lines", cls: "num", render: (p) => store.customerPoLinesFor(p.id).length },
    { label: "SO progress", render: (p) => <ProgressPill status={progress(p)} /> },
    { label: "", render: (p) => {
      const hasSos = store.customerPoLinesFor(p.id).some((l) => store.sosForPoLine(l.id).length > 0);
      return <div className="btn-row">
        <Btn onClick={() => setViewId(p.id)}>View</Btn>
        {canEdit && p.status === "Open" && <Btn onClick={() => setEditing({ ...p })}>Edit</Btn>}
        {canEdit && !hasSos && <>
          {p.status === "Open" && <Btn onClick={() => confirm(`Cancel customer PO ${p.poNo}?`, () => {
            const err = store.cancelCustomerPo(p.id);
            toast(err || "Customer PO cancelled", err ? "err" : "ok");
          }, "Cancel PO")}>Cancel</Btn>}
          <Btn variant="danger" onClick={() => confirm(`Delete customer PO ${p.poNo} and its lines? This cannot be undone.`, () => {
            const err = store.deleteCustomerPo(p.id);
            toast(err || "Customer PO deleted", err ? "err" : "ok");
          }, "Delete PO")}>Delete</Btn>
        </>}
      </div>;
    } },
  ];

  const lineCols: Col<CustomerPoLine>[] = [
    { label: "Line", cls: "num", render: (l) => l.lineNo },
    { label: "Finish Good", render: (l) => <><div className="mono">{l.kodeBarang || l.fgId}</div><div className="hint">{db.fgs.find((f) => f.id === l.fgId)?.deskripsi || ""}</div></> },
    { label: "PO Qty", cls: "num", render: (l) => Engine.fmtNum(l.qty, 0) },
    { label: "In SOs", cls: "num", render: (l) => Engine.fmtNum(store.poLineOpenedQty(l.id), 0) },
    { label: "Open Qty", cls: "num", render: (l) => <b>{Engine.fmtNum(store.poLineOpenQty(l.id), 0)}</b> },
    { label: "Delivery", cls: "mono", render: (l) => l.deliveryDate },
    { label: "Progress", render: (l) => <ProgressPill status={store.poLineProgress(l.id)} /> },
    { label: "Sales Orders", render: (l) => <div className="mono">{store.sosForPoLine(l.id).map((s) => s.noSo).join(", ") || "-"}</div> },
    { label: "", render: (l) => canEdit && viewing?.status === "Open" ? <Btn variant="primary"
      disabled={store.poLineOpenQty(l.id) <= 0} onClick={() => setOpening({
        id: "", noSo: "", customerId: viewing.customerId, fgId: l.fgId, kodeBarang: l.kodeBarang,
        nettoPerUnit: 0, orderQty: store.poLineOpenQty(l.id), deliveryDate: l.deliveryDate,
        status: "Draft", note: l.note, createdBy: "", poLineId: l.id,
      })}>Open SO</Btn> : null },
  ];

  return <>
    <PageHead title="Customer PO" sub="Register the customer's purchase order, then open Sales Orders per line. Split quantities and delivery dates are supported."
      actions={canEdit ? <Btn variant="primary" onClick={() => setEditing({
        id: "", poNo: "", customerId: "", poDate: Engine.todayISO(), status: "Open", note: "", createdBy: "",
      })}>+ Register Customer PO</Btn> : undefined} />
    <Card title="Customer purchase orders" tight actions={<>
      <TextInput placeholder="Search PO / customer / F/G…" value={q} onChange={(e) => setQ(e.target.value)} />
      <Select options={[["", "All statuses"], ["Open", "Open"], ["Cancelled", "Cancelled"]]} value={status} onChange={setStatus} />
    </>}>
      <DataTable cols={cols} rows={rows} getKey={(p) => p.id} emptyText="No customer PO yet." />
    </Card>
    {!canEdit && <div className="hint" style={{ marginTop: 6 }}>Read-only for {db.meta.user.role} - customer POs are registered by Marketing.</div>}
    {editing && <CustomerPoEditor key={editing.id || "new"} rec={editing} onClose={() => setEditing(null)} />}
    {viewing && !opening && <Modal wide title={`Customer PO - ${viewing.poNo}`} onClose={() => setViewId("")}
      actions={[{ label: "Sales Orders", onClick: () => { setViewId(""); navigate({ to: "/so" }); } }]}>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Customer</dt><dd>{custName(viewing.customerId)}</dd>
        <dt>PO Date</dt><dd>{viewing.poDate || "-"}</dd>
        <dt>SO progress</dt><dd><ProgressPill status={progress(viewing)} /></dd>
        <dt>Note</dt><dd>{viewing.note || "-"}</dd>
      </dl>
      <div className="customer-po-detail"><DataTable cols={lineCols} rows={store.customerPoLinesFor(viewing.id)} getKey={(l) => l.id} /></div>
      <div className="hint" style={{ marginTop: 10 }}>Open qty is the PO qty minus all linked SO quantities, including Draft SOs. Deleting a Draft SO returns its quantity here.</div>
    </Modal>}
    {opening && <SalesOrderEditor rec={opening} isNew fgs={db.fgs} customers={db.customers} locked={false}
      onClose={() => setOpening(null)} onSave={(rec) => {
        store.saveSalesOrder(rec, true, null);
        setOpening(null);
        toast(`Sales order ${rec.noSo} saved`, "ok");
      }} />}
  </>;
}

function ProgressPill({ status }: { status: string }) {
  return <span className={"pill " + (status === "Fully opened" ? "aktif" : status === "Partial" ? "info" : status === "Cancelled" ? "disc" : "pending")}>{status}</span>;
}

function CustomerPoEditor({ rec, onClose }: { rec: CustomerPo; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState({ ...rec });
  const [lines, setLines] = useState<CustomerPoLine[]>(rec.id ? store.customerPoLinesFor(rec.id).map((l) => ({ ...l })) : [newLine()]);
  const hasSos = lines.some((l) => store.sosForPoLine(l.id).length > 0);
  const customerOptions: [string, string][] = db.customers.map((c) => [c.id, `${c.name} (${c.id})`]);
  const fgOptions: [string, string][] = db.fgs.filter((f) => f.status === "Aktif").slice().sort(sortFgDescCompare)
    .map((f) => [f.id, `${f.deskripsi || f.kodeFG} (${f.kodeFG})`]);
  function update(i: number, patch: Partial<CustomerPoLine>) {
    setLines(lines.map((l, n) => n === i ? { ...l, ...patch } : l));
  }
  function save() {
    for (let i = 0; i < lines.length; i++) {
      const fg = db.fgs.find((f) => f.id === lines[i].fgId);
      if (fg && fg.status !== "Aktif" && !store.sosForPoLine(lines[i].id).length) {
        return toast(`Line ${i + 1}: only Active Finish Goods may be ordered`, "err");
      }
    }
    const result = store.saveCustomerPo(draft, lines, !rec.id);
    if ("error" in result) return toast(result.error, "err");
    onClose();
    toast(`Customer PO ${result.po.poNo} saved`, "ok");
  }
  return <Modal wide title={rec.id ? `Edit Customer PO - ${rec.poNo}` : "Register Customer PO"} onClose={onClose}
    actions={[{ label: "Save Customer PO", cls: "primary", onClick: save }]}>
    <div className="form-grid" style={{ marginBottom: 16 }}>
      <Field label="Customer">
        {hasSos ? <TextInput disabled value={db.customers.find((c) => c.id === draft.customerId)?.name || draft.customerId} />
          : <ComboBox options={customerOptions} value={draft.customerId} placeholder="Type to search customer…" onChange={(customerId) => setDraft({ ...draft, customerId })} />}
      </Field>
      <Field label="Customer PO No"><TextInput value={draft.poNo} onChange={(e) => setDraft({ ...draft, poNo: e.target.value })} /></Field>
      <Field label="PO Date"><TextInput type="date" value={draft.poDate} onChange={(e) => setDraft({ ...draft, poDate: e.target.value })} /></Field>
      <Field label="Note"><TextArea rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
    </div>
    {lines.map((l, i) => {
      const opened = store.poLineOpenedQty(l.id);
      const locked = store.sosForPoLine(l.id).length > 0;
      return <section className="customer-po-line" key={l.id || `new-${i}`} style={{ borderTop: "1px solid var(--line)", paddingTop: 12, marginBottom: 16 }}>
        <div className="btn-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <b>Line {i + 1}</b><Btn variant="danger" disabled={locked} onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove line</Btn>
        </div>
        <div className="form-grid">
          <Field label="Finish Good (Active only)" hint={locked ? "This line has SOs - Finish Good is locked." : undefined}>
            {locked ? <TextInput disabled value={db.fgs.find((f) => f.id === l.fgId)?.deskripsi || l.fgId} />
              : <ComboBox options={fgOptions} value={l.fgId} placeholder="Type to search Finish Good…" onChange={(fgId) => update(i, { fgId, kodeBarang: db.fgs.find((f) => f.id === fgId)?.kodeFG || "" })} />}
          </Field>
          <Field label="F/G Code"><TextInput disabled value={l.kodeBarang} /></Field>
          <Field label="PO Qty (pcs)" hint={locked ? `${Engine.fmtNum(opened, 0)} pcs already in SOs.` : undefined}>
            <TextInput type="number" min={locked ? opened : 1} step="1" value={String(l.qty || "")} onChange={(e) => update(i, { qty: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="Requested Delivery Date"><TextInput type="date" value={l.deliveryDate} onChange={(e) => update(i, { deliveryDate: e.target.value })} /></Field>
          <Field label="Line Note"><TextArea rows={2} value={l.note} onChange={(e) => update(i, { note: e.target.value })} /></Field>
        </div>
      </section>;
    })}
    <Btn onClick={() => setLines([...lines, newLine()])}>+ Add line</Btn>
  </Modal>;
}
