import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { PurchaseOrder, PurchaseReq } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select, TextArea, TextInput,
  useToast, type Col,
} from "../../ui/primitives";
import { printPurchaseOrder } from "./print";

const SUB = "Raise a Purchase Order (FR-PP-14) from the open purchase requisitions PPIC produced, then receive each line into a Quarantine lot. Goods receipt posts to the stock ledger; QA releases the lot on the Warehouse page.";

function poPill(status: string) {
  const cls = status === "Closed" ? "aktif" : status === "Partial" ? "info" : status === "Cancelled" ? "nonaktif" : "pending";
  return <span className={"pill " + cls}>{status || "Open"}</span>;
}
function prPill(status: string) {
  const cls = status === "Ordered" ? "info" : status === "Cancelled" ? "nonaktif" : "pending";
  return <span className={"pill " + cls}>{status || "Open"}</span>;
}
const remaining = (p: PurchaseOrder) => Math.max(0, Engine.round4((Number(p.qty) || 0) - (Number(p.receivedQty) || 0)));

export function PurchasingPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const canBuy = rbac.canPurchase();
  const canRcv = rbac.canReceive();
  const [tab, setTab] = useState<"pr" | "po">("pr");
  const [prQ, setPrQ] = useState("");
  const [prStatus, setPrStatus] = useState("Open");
  const [poQ, setPoQ] = useState("");
  const [poStatus, setPoStatus] = useState("");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState<PurchaseReq[] | null>(null);
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);

  const prNeedle = prQ.trim().toLowerCase();
  const prRows = db.purchaseReqs.filter((r) => {
    if (prStatus && r.status !== prStatus) return false;
    if (!prNeedle) return true;
    return `${r.reqNo} ${r.materialCode} ${r.materialName} ${r.supplier}`.toLowerCase().includes(prNeedle);
  });
  const poNeedle = poQ.trim().toLowerCase();
  const poRows = db.purchaseOrders.filter((p) => {
    if (poStatus && p.status !== poStatus) return false;
    if (!poNeedle) return true;
    return `${p.poNo} ${p.supplier} ${p.materialCode} ${p.materialName}`.toLowerCase().includes(poNeedle);
  });
  const selectedIds = Object.keys(sel).filter((k) => sel[k]);

  const prCols: Col<PurchaseReq>[] = [
    ...(canBuy ? [{
      label: "",
      render: (r: PurchaseReq) => (
        <input type="checkbox" aria-label={`Select ${r.reqNo}`} checked={!!sel[r.id]} disabled={r.status !== "Open"}
          onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} />
      ),
    } as Col<PurchaseReq>] : []),
    { label: "Req No", cls: "mono", render: (r) => <b>{r.reqNo || "-"}</b> },
    { label: "Material", cls: "mono", render: (r) => r.materialCode },
    { label: "Name", render: (r) => r.materialName },
    { label: "Qty", cls: "num", render: (r) => <><b>{Engine.fmtNum(r.qty)}</b> {r.unit}</> },
    { label: "Supplier", render: (r) => r.supplier || "-" },
    { label: "Required by", cls: "mono", render: (r) => r.requiredBy || "-" },
    { label: "Status", render: (r) => prPill(r.status) },
  ];

  const poCols: Col<PurchaseOrder>[] = [
    { label: "PO No", cls: "mono", render: (p) => <b>{p.poNo}</b> },
    { label: "Supplier", render: (p) => p.supplier || "-" },
    { label: "Material", cls: "mono", render: (p) => p.materialCode },
    { label: "Name", render: (p) => p.materialName },
    { label: "Ordered", cls: "num", render: (p) => `${Engine.fmtNum(p.qty)} ${p.unit}` },
    { label: "Received", cls: "num", render: (p) => Engine.fmtNum(p.receivedQty || 0) },
    { label: "Unit price", cls: "num", render: (p) => (p.unitPrice ? Engine.fmtNum(p.unitPrice, 2) : "-") },
    { label: "ETA", cls: "mono", render: (p) => p.eta || "-" },
    { label: "Status", render: (p) => poPill(p.status) },
    {
      label: "",
      render: (p) => (
        <div className="btn-row">
          {canRcv && (p.status === "Open" || p.status === "Partial") && (
            <Btn variant="primary" onClick={() => setReceiving(p)}>Receive</Btn>
          )}
          <Btn onClick={() => printPurchaseOrder(p.poNo, db)}>Print PO</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Purchasing" sub={SUB} />
      <Card title={tab === "pr" ? "Purchase requisitions (FR-PP-11)" : "Purchase orders (FR-PP-14)"} tight
        actions={
          <>
            <Chip active={tab === "pr"} onClick={() => setTab("pr")}>Requisitions</Chip>
            <Chip active={tab === "po"} onClick={() => setTab("po")}>Purchase orders</Chip>
          </>
        }>
        {tab === "pr" ? (
          <>
            <div className="toolbar" style={{ margin: "0 10px 8px" }}>
              <TextInput placeholder="Search req no / material / supplier…" value={prQ} onChange={(e) => setPrQ(e.target.value)} />
              <Select value={prStatus} onChange={setPrStatus}
                options={[["Open", "Open"], ["Ordered", "Ordered"], ["Cancelled", "Cancelled"], ["", "All"]]} />
              <div className="spacer" />
              <span className="hint">{selectedIds.length} selected</span>
              {canBuy && (
                <Btn variant="primary" disabled={!selectedIds.length}
                  onClick={() => setCreating(prRows.filter((r) => selectedIds.includes(r.id)))}>
                  Create PO from selected
                </Btn>
              )}
            </div>
            <DataTable cols={prCols} rows={prRows} getKey={(r) => r.id}
              emptyText="No purchase requisition lines. Run PPIC netting to raise the Astoria shortfall." />
          </>
        ) : (
          <>
            <div className="toolbar" style={{ margin: "0 10px 8px" }}>
              <TextInput placeholder="Search PO no / supplier / material…" value={poQ} onChange={(e) => setPoQ(e.target.value)} />
              <Select value={poStatus} onChange={setPoStatus}
                options={[["", "All statuses"], ["Open", "Open"], ["Partial", "Partial"], ["Closed", "Closed"], ["Cancelled", "Cancelled"]]} />
              <div className="spacer" />
              <span className="hint">{db.purchaseOrders.length} lines</span>
            </div>
            <DataTable cols={poCols} rows={poRows} getKey={(p) => p.id} emptyText="No purchase order yet." />
          </>
        )}
      </Card>
      {!canBuy && !canRcv && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - purchasing is run by Purchasing / Warehouse.
        </div>
      )}
      {creating && (
        <CreatePoModal
          lines={creating}
          suppliers={db.suppliers}
          onClose={() => setCreating(null)}
          onCreate={(opts) => {
            const res = store.createPoFromPr(creating.map((r) => r.id), opts);
            setCreating(null);
            setSel({});
            toast(`Purchase order ${res.poNo} created (${res.count} line(s))`, "ok");
            setTab("po");
          }}
        />
      )}
      {receiving && (
        <ReceiveModal po={receiving} onClose={() => setReceiving(null)}
          onReceive={(data) => {
            const lot = store.receivePoLine(receiving.id, data);
            if (!lot) { toast("Receipt failed", "err"); return; }
            setReceiving(null);
            toast(`Received ${Engine.fmtNum(data.qty, 2)} ${lot.uom} into lot ${lot.lotNo || lot.id} (Quarantine)`, "ok");
          }} />
      )}
    </>
  );
}

function CreatePoModal(props: {
  lines: PurchaseReq[]; suppliers: { id: string; name: string }[];
  onClose(): void;
  onCreate(opts: { supplier: string; supplierId: string; eta: string; leadDays: number; prices: Record<string, number>; note: string }): void;
}) {
  const { lines, suppliers } = props;
  const [supplierId, setSupplierId] = useState(lines[0]?.supplierId || "");
  const [eta, setEta] = useState("");
  const [lead, setLead] = useState("0");
  const [note, setNote] = useState("");
  const [prices, setPrices] = useState<Record<string, string>>({});

  const supplierOpts: [string, string][] = ([["", "(no supplier)"]] as [string, string][])
    .concat(suppliers.map((s) => [s.id, s.name || s.id] as [string, string]));
  const cols: Col<PurchaseReq>[] = [
    { label: "Material", cls: "mono", render: (r) => r.materialCode },
    { label: "Name", render: (r) => r.materialName },
    { label: "Qty", cls: "num", render: (r) => `${Engine.fmtNum(r.qty)} ${r.unit}` },
    {
      label: "Unit price",
      render: (r) => (
        <TextInput type="number" step="0.01" min="0" style={{ width: 120 }} value={prices[r.id] ?? ""}
          onChange={(e) => setPrices({ ...prices, [r.id]: e.target.value })} />
      ),
    },
  ];

  function create() {
    const priceMap: Record<string, number> = {};
    Object.keys(prices).forEach((k) => { priceMap[k] = Number(prices[k]) || 0; });
    props.onCreate({
      supplierId,
      supplier: suppliers.find((s) => s.id === supplierId)?.name || "",
      eta, leadDays: Number(lead) || 0, prices: priceMap, note: note.trim(),
    });
  }

  return (
    <Modal wide title={`New Purchase Order - ${lines.length} line(s)`} onClose={props.onClose}
      actions={[{ label: "Create Purchase Order", cls: "primary", onClick: create }]}>
      <div className="form-grid">
        <Field label="Supplier" hint="One supplier per PO; preselected from the requisition lines.">
          <ComboBox options={supplierOpts} value={supplierId} placeholder="Type to search supplier…" onChange={setSupplierId} />
        </Field>
        <Field label="ETA" hint="Expected arrival date.">
          <TextInput type="date" value={eta} onChange={(e) => setEta(e.target.value)} />
        </Field>
        <Field label="Lead time (days)">
          <TextInput type="number" step="1" min="0" value={lead} onChange={(e) => setLead(e.target.value)} />
        </Field>
      </div>
      <div style={{ fontWeight: 700, fontSize: 12.5, margin: "8px 0 4px" }}>Order lines</div>
      <DataTable cols={cols} rows={lines} getKey={(r) => r.id} />
      <Field label="Note" hint="PO notes / terms">
        <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

function ReceiveModal(props: {
  po: PurchaseOrder; onClose(): void;
  onReceive(data: { qty: number; lotNo: string; receivedAt: string; expiry: string; coaRef: string; halalRef: string; msdsRef: string; note: string }): void;
}) {
  const { po } = props;
  const toast = useToast();
  const [qty, setQty] = useState(String(remaining(po) || ""));
  const [lotNo, setLotNo] = useState("");
  const [receivedAt, setReceivedAt] = useState(Engine.todayISO());
  const [expiry, setExpiry] = useState("");
  const [coa, setCoa] = useState("");
  const [halal, setHalal] = useState("");
  const [msds, setMsds] = useState("");
  const [note, setNote] = useState("");

  function receive() {
    const n = Number(qty) || 0;
    if (n <= 0) return toast("Received quantity must be positive", "err");
    props.onReceive({
      qty: n, lotNo: lotNo.trim(), receivedAt: receivedAt || Engine.todayISO(),
      expiry, coaRef: coa.trim(), halalRef: halal.trim(), msdsRef: msds.trim(), note: note.trim(),
    });
  }

  return (
    <Modal wide title={`Receive - ${po.poNo} / ${po.materialCode}`} onClose={props.onClose}
      actions={[{ label: "Receive into Quarantine", cls: "primary", onClick: receive }]}>
      <div className="hint" style={{ marginBottom: 10 }}>
        {po.materialName} - ordered {Engine.fmtNum(po.qty)} {po.unit}, already received {Engine.fmtNum(po.receivedQty || 0)},
        remaining {Engine.fmtNum(remaining(po))}.
      </div>
      <div className="form-grid">
        <Field label={`Qty received (${po.unit})`} hint="Creates a Quarantine lot and posts a RECEIPT to the ledger.">
          <TextInput type="number" step="0.0001" min="0" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="No. Analisa / lot" hint="Supplier lot / CIKC number printed on the FR-PP-10 tag.">
          <TextInput value={lotNo} onChange={(e) => setLotNo(e.target.value)} />
        </Field>
        <Field label="Received date">
          <TextInput type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </Field>
        <Field label="Expiry date">
          <TextInput type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </Field>
        <Field label="COA ref"><TextInput value={coa} onChange={(e) => setCoa(e.target.value)} /></Field>
        <Field label="Halal ref"><TextInput value={halal} onChange={(e) => setHalal(e.target.value)} /></Field>
        <Field label="MSDS ref"><TextInput value={msds} onChange={(e) => setMsds(e.target.value)} /></Field>
      </div>
      <Field label="Note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}
