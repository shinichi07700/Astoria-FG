import { useState, type ReactNode } from "react";
import { Engine } from "../../lib/engine";
import { sortFgDescCompare } from "../../lib/store/createStore";
import type { Calloff, Db, Fg, PurchaseReq, SalesOrder, WorkOrderBulk } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag, TextArea, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printSalesOrder } from "./print";

const SUB = "Marketing raises the customer order (FR-MK-03): an Active Finish Good, order quantity and delivery date. Confirming locks the commercial fields; a Confirmed order drives PPIC netting.";

function soStatusClass(status: string): string {
  return status === "Confirmed" ? "info" : status === "Closed" ? "aktif" : "pending";
}

export function SalesOrderPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = rbac.canEditSO();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [editing, setEditing] = useState<SalesOrder | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [viewing, setViewing] = useState<SalesOrder | null>(null);

  const custName = (id: string) => (id ? db.customers.find((c) => c.id === id)?.name || id : "-");
  const fgOf = (id: string) => db.fgs.find((f) => f.id === id);

  const needle = q.trim().toLowerCase();
  const rows = db.salesOrders.filter((s) => {
    if (statusFilter && s.status !== statusFilter) return false;
    if (!needle) return true;
    const cust = (s.customerId ? db.customers.find((c) => c.id === s.customerId)?.name : "") || s.customerId || "-";
    const f = s.fgId ? db.fgs.find((x) => x.id === s.fgId) : undefined;
    const fgText = f ? `${f.kodeFG} - ${f.deskripsi || ""}` : s.fgId || "-";
    return `${s.noSo} ${cust} ${fgText} ${s.kodeBarang}`.toLowerCase().includes(needle);
  });

  function doTransition(so: SalesOrder, to: string) {
    const message = to === "Confirmed"
      ? `Confirm ${so.noSo}? The commercial fields lock and PPIC can start netting.`
      : `Close ${so.noSo}? This marks the demand fulfilled.`;
    confirm(message, () => {
      if (store.transitionSO(so.id, to)) toast(`Sales order ${to.toLowerCase()}`, "ok");
      else toast("Transition not allowed for your role", "err");
    }, to === "Confirmed" ? "Confirm order" : "Close order");
  }

  const cols: Col<SalesOrder>[] = [
    { label: "No SO", cls: "mono", render: (s) => <b>{s.noSo}</b> },
    { label: "Customer", render: (s) => custName(s.customerId) },
    { label: "Customer PO", cls: "mono", render: (s) => {
      const line = db.customerPoLines.find((l) => l.id === s.poLineId);
      const po = line ? store.customerPoById(line.poId) : null;
      return po ? `${po.poNo} / line ${line!.lineNo}` : "-";
    } },
    {
      label: "Finish Good",
      render: (s) => {
        const f = fgOf(s.fgId);
        return <div><div className="mono">{f ? f.kodeFG : s.fgId || "-"}</div><div className="hint">{f?.deskripsi ?? ""}</div></div>;
      },
    },
    { label: "F/G Code", cls: "mono", render: (s) => s.kodeBarang || "-" },
    { label: "Order Qty", cls: "num", render: (s) => <b>{Engine.fmtNum(s.orderQty, 0)}</b> },
    { label: "Delivery", cls: "mono", render: (s) => s.deliveryDate || "-" },
    { label: "Status", render: (s) => <span className={"pill " + soStatusClass(s.status)}>{s.status || "Draft"}</span> },
    {
      label: "",
      render: (s) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(s)}>View</Btn>
          {canEdit && s.status === "Draft" && (
            <Btn onClick={() => { setEditing({ ...s }); setIsNew(false); }}>Edit</Btn>
          )}
          {rbac.transitionsFrom("salesOrder", s.status).map((t) => (
            <Btn key={t.to} variant="primary" onClick={() => doTransition(s, t.to)}>
              {t.to === "Confirmed" ? "Confirm" : t.to === "Closed" ? "Close" : t.to}
            </Btn>
          ))}
          {canEdit && s.status === "Draft" && (
            <Btn variant="danger" onClick={() => confirm(`Delete sales order ${s.noSo}? This cannot be undone.`, () => {
              store.deleteSalesOrder(s.id);
              toast("Sales order deleted", "ok");
            }, "Yes, delete")}>Delete</Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Sales Order" sub={SUB}
        actions={canEdit ? <Btn variant="primary" onClick={() => {
          setEditing({
            id: "", noSo: "", customerId: "", fgId: "", kodeBarang: "", nettoPerUnit: 0, orderQty: 0,
            deliveryDate: "", status: "Draft", note: "", createdBy: "",
          });
          setIsNew(true);
        }}>+ New Sales Order</Btn> : undefined} />
      <Card title="Sales orders" actions={
        <>
          <TextInput placeholder="Search no SO / customer / F/G…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={statusFilter} onChange={setStatusFilter} options={[["", "All statuses"], ["Draft", "Draft"], ["Confirmed", "Confirmed"], ["Closed", "Closed"]]} />
        </>
      } tight>
        <DataTable cols={cols} rows={rows} getKey={(s) => s.id}
          emptyText={"No sales order yet." + (canEdit ? " Create the first one." : "")} />
      </Card>
      {!canEdit && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - sales orders are raised by Marketing.
        </div>
      )}
      {editing && (
        <SalesOrderEditor
          key={editing.id || "new"}
          rec={editing}
          isNew={isNew}
          fgs={db.fgs}
          customers={db.customers}
          locked={!isNew && rbac.lockedGroups("salesOrder", editing.status).includes("commercial")}
          onClose={() => setEditing(null)}
          onSave={(rec) => {
            store.saveSalesOrder(rec, isNew, isNew ? null : editing.id);
            setEditing(null);
            toast(`Sales order ${rec.noSo} saved`, "ok");
          }}
        />
      )}
      {viewing && (
        <SoView rec={viewing} db={db} onClose={() => setViewing(null)} />
      )}
    </>
  );
}

export function SalesOrderEditor(props: {
  rec: SalesOrder; isNew: boolean; fgs: Fg[]; customers: { id: string; name: string }[];
  locked: boolean; onClose(): void; onSave(rec: SalesOrder): void;
}) {
  const store = useStore();
  const toast = useToast();
  const { rec, fgs, customers, locked } = props;
  const [draft, setDraft] = useState<SalesOrder>({ ...rec });
  const db = useDb();
  const poLine = db.customerPoLines.find((l) => l.id === draft.poLineId);
  const po = poLine ? store.customerPoById(poLine.poId) : null;

  const custOpts: [string, string][] = ([["", "(no customer)"]] as [string, string][])
    .concat(customers.map((c) => [c.id, `${c.name || c.id}  (${c.id})`] as [string, string]));
  if (draft.customerId && !customers.some((c) => c.id === draft.customerId)) {
    custOpts.push([draft.customerId, `${draft.customerId}  (not in master)`]);
  }
  const aktif = fgs.filter((f) => f.status === "Aktif").slice().sort(sortFgDescCompare);
  const fgOpts: [string, string][] = ([["", "(select an Aktif Finish Good)"]] as [string, string][])
    .concat(aktif.map((f) => [f.id, f.deskripsi || f.kodeFG || f.id] as [string, string]));
  if (draft.fgId && !aktif.some((f) => f.id === draft.fgId)) {
    const cur = fgs.find((f) => f.id === draft.fgId);
    fgOpts.push([draft.fgId, `${cur?.deskripsi || draft.fgId}  (not Aktif)`]);
  }

  function save() {
    const fg = fgs.find((f) => f.id === draft.fgId);
    if (!draft.fgId || !fg) return toast("Select a Finish Good", "err");
    if (fg.status !== "Aktif") {
      return toast(`Finish Good ${fg.kodeFG} is ${fg.status || "not Aktif"} - only Active SKUs may be ordered`, "err");
    }
    if (draft.orderQty <= 0) return toast("Order quantity must be positive", "err");
    if (!draft.deliveryDate) return toast("Delivery date is required", "err");
    const poError = store.checkSoAgainstPo(draft);
    if (poError) return toast(poError, "err");
    const next: SalesOrder = {
      ...draft,
      kodeBarang: draft.kodeBarang.trim(),
      note: draft.note.trim(),
    };
    if (props.isNew) {
      next.id = store.uid("SO");
      next.noSo = Engine.noRequest("SO", store.nextSeq("so"), Engine.todayISO());
      next.status = "Draft";
      next.createdBy = store.get().meta.user.email || store.get().meta.user.name || "";
    }
    props.onSave(next);
  }

  return (
    <Modal wide title={props.isNew ? "New Sales Order" : `Sales Order - ${rec.noSo || rec.id}`} onClose={props.onClose}
      actions={locked ? [] : [{ label: "Save Sales Order", cls: "primary", onClick: save }]}>
      {locked && (
        <div className="hint" style={{ marginBottom: 10 }}>
          This order is {rec.status} - commercial fields are locked.
        </div>
      )}
      {po && poLine && <div className="hint" style={{ marginBottom: 10 }}>
        Customer PO <b>{po.poNo}</b> / line {poLine.lineNo} - available for this SO: <b>{Engine.fmtNum(store.poLineOpenQty(poLine.id, draft.id), 0)} pcs</b>.
      </div>}
      <div className="form-grid">
        <Field label="Customer" hint="Brand owner / customer (Master Customer).">
          {locked || draft.poLineId ? <TextInput disabled value={customers.find((c) => c.id === draft.customerId)?.name || draft.customerId} />
            : <ComboBox options={custOpts} value={draft.customerId} placeholder="Type to search customer…"
              onChange={(v) => setDraft({ ...draft, customerId: v })} />}
        </Field>
        <Field label="Finish Good (Active only)" hint="Only Active SKUs may be ordered.">
          {locked || draft.poLineId ? <TextInput disabled value={fgs.find((f) => f.id === draft.fgId)?.deskripsi || draft.fgId} />
            : <ComboBox options={fgOpts} value={draft.fgId} placeholder="Type to search Finish Good…"
              onChange={(v) => {
                const fg = fgs.find((f) => f.id === v);
                setDraft({ ...draft, fgId: v, kodeBarang: fg ? fg.kodeFG : "" });
              }} />}
        </Field>
        <Field label="F/G Code" hint="Auto-filled from the selected Finish Good (read-only).">
          <TextInput value={draft.kodeBarang} placeholder="Auto from Finish Good" disabled
            style={{ background: "#f4f5f7", color: "var(--muted)", cursor: "not-allowed" }} />
        </Field>
        <Field label="Order Qty (pcs)">
          <TextInput type="number" step="1" min="1" value={String(draft.orderQty || "")} disabled={locked}
            onChange={(e) => setDraft({ ...draft, orderQty: Number(e.target.value) || 0 })} />
        </Field>
        <Field label="Delivery Date">
          <TextInput type="date" value={draft.deliveryDate} disabled={locked}
            onChange={(e) => setDraft({ ...draft, deliveryDate: e.target.value })} />
        </Field>
        <Field label="Note" hint="Order notes / special instructions">
          <TextArea rows={2} disabled={locked} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function SoView(props: {
  rec: SalesOrder; db: Db; onClose(): void;
}) {
  const { rec, db } = props;
  const custName = (id: string) => (id ? db.customers.find((c) => c.id === id)?.name || id : "-");
  const fg = db.fgs.find((f) => f.id === rec.fgId);
  const poLine = db.customerPoLines.find((l) => l.id === rec.poLineId);
  const po = db.customerPos.find((p) => p.id === poLine?.poId);
  const prs = db.purchaseReqs.filter((r) => r.soId === rec.id);
  const cos = db.calloffs.filter((r) => r.soId === rec.id);
  const wos = db.workOrdersBulk.filter((r) => r.soId === rec.id);

  const prCols: Col<PurchaseReq>[] = [
    { label: "Req No", cls: "mono", render: (r) => r.reqNo },
    { label: "Material", cls: "mono", render: (r) => r.materialCode },
    { label: "Name", render: (r) => r.materialName },
    { label: "Qty", cls: "num", render: (r) => `${Engine.fmtNum(r.qty)} ${r.unit}` },
    { label: "Required by", cls: "mono", render: (r) => r.requiredBy },
    { label: "Status", render: (r) => <Tag>{r.status}</Tag> },
  ];
  const coCols: Col<Calloff>[] = [
    { label: "Call-off No", cls: "mono", render: (r) => r.callOffNo },
    { label: "Material", cls: "mono", render: (r) => r.materialCode },
    { label: "Name", render: (r) => r.materialName },
    { label: "Qty", cls: "num", render: (r) => `${Engine.fmtNum(r.qty)} ${r.unit}` },
    { label: "Required by", cls: "mono", render: (r) => r.requiredBy },
    { label: "Status", render: (r) => <Tag>{r.status}</Tag> },
  ];
  const woCols: Col<WorkOrderBulk>[] = [
    { label: "Campaign", cls: "mono", render: (r) => r.campaignNo },
    { label: "WO No", cls: "mono", render: (r) => r.woNo },
    { label: "Batch", cls: "num", render: (r) => r.batchSeq },
    {
      label: "Mixer",
      render: (r) => <span className="mono">{db.mixers.find((m) => m.id === r.mixerId)?.name ?? (r.mixerId || "-")}</span>,
    },
    { label: "Planned kg", cls: "num", render: (r) => Engine.fmtNum(r.plannedKg) },
    { label: "Status", render: (r) => <Tag>{r.status}</Tag> },
  ];

  return (
    <Modal wide title={`Sales Order ${rec.noSo}`} onClose={props.onClose}
      actions={[{ label: "Print (FR-MK-03)", cls: "primary", onClick: () => printSalesOrder(rec, db) }]}>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Status</dt><dd><span className={"pill " + soStatusClass(rec.status)}>{rec.status || "Draft"}</span></dd>
        <dt>Customer</dt><dd>{custName(rec.customerId)}</dd>
        {po && poLine && <><dt>Customer PO</dt><dd className="mono">{po.poNo} / line {poLine.lineNo}</dd></>}
        <dt>Finish Good</dt><dd className="mono">{fg ? `${fg.kodeFG} - ${fg.deskripsi || ""}` : rec.fgId || "-"}</dd>
        <dt>F/G Code</dt><dd className="mono">{rec.kodeBarang || "-"}</dd>
        <dt>Order Qty</dt><dd>{Engine.fmtNum(rec.orderQty, 0)} pcs</dd>
        <dt>Delivery date</dt><dd className="mono">{rec.deliveryDate || "-"}</dd>
        <dt>Created by</dt><dd>{rec.createdBy || "-"}</dd>
        <dt>Note</dt><dd>{rec.note || "-"}</dd>
      </dl>
      <LinkedBlock title="Purchase requisition lines" count={prs.length}>
        {prs.length ? <DataTable cols={prCols} rows={prs} getKey={(r) => r.id} /> : null}
      </LinkedBlock>
      <LinkedBlock title="Call-off lines (customer-supplied)" count={cos.length}>
        {cos.length ? <DataTable cols={coCols} rows={cos} getKey={(r) => r.id} /> : null}
      </LinkedBlock>
      <LinkedBlock title="Bulk campaign batches" count={wos.length}>
        {wos.length ? <DataTable cols={woCols} rows={wos} getKey={(r) => r.id} /> : null}
      </LinkedBlock>
    </Modal>
  );
}

function LinkedBlock(props: { title: string; count: number; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>{props.title} ({props.count})</div>
      {props.children ?? <div className="hint">None yet - run PPIC netting for this order.</div>}
    </div>
  );
}
