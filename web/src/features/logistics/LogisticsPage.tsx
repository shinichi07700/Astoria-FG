import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { DeliveryLine, DeliveryOrder, FgReceipt, FgTxn } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag,
  TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printFgReceipt, printSuratJalan } from "./print";

const SUB = "Receive an approved packing batch into finished-goods stock (FR-PR-02 backflushes the component lots and posts the Kartu Stock Barang Jadi), then ship it out on a Surat Jalan against a confirmed sales order - closing the SJ draws FG stock down and closes the SO once fully delivered.";

type Tab = "fg" | "kartu" | "sj";

function doPill(status: string) {
  const cls = status === "Closed" ? "aktif" : status === "Void" ? "nonaktif" : "info";
  return <span className={"pill " + cls}>{status || "Open"}</span>;
}

export function LogisticsPage() {
  const [tab, setTab] = useState<Tab>("fg");
  const db = useDb();
  const rbac = useRbac();
  return (
    <>
      <PageHead title="FG & Logistics" sub={SUB} />
      <Card
        title={tab === "fg" ? "FG receipts (FR-PR-02)"
          : tab === "kartu" ? "Kartu Stock Barang Jadi (FG ledger)"
          : "Surat Jalan (delivery orders)"}
        tight
        actions={
          <>
            <Chip active={tab === "fg"} onClick={() => setTab("fg")}>FG receipts</Chip>
            <Chip active={tab === "kartu"} onClick={() => setTab("kartu")}>Kartu Stock Barang Jadi</Chip>
            <Chip active={tab === "sj"} onClick={() => setTab("sj")}>Surat Jalan</Chip>
          </>
        }>
        {tab === "fg" ? <ReceiptsTab /> : tab === "kartu" ? <KartuFgTab /> : <SjTab />}
      </Card>
      {!rbac.canReceiveFg() && !rbac.canDeliver() && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - Warehouse/Production receive FG stock and Warehouse ships it.
        </div>
      )}
    </>
  );
}

/* ---------------- 1. FG receipts ---------------- */

function ReceiptsTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const canRcv = rbac.canReceiveFg();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<FgReceipt | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.fgReceipts.filter((r) => {
    if (!needle) return true;
    return `${r.receiptNo} ${r.kodeFg} ${r.batchLot} ${r.campaignNo}`.toLowerCase().includes(needle);
  });

  function openEditor() {
    const received = new Set(db.fgReceipts.map((r) => String(r.woPackId)).filter(Boolean));
    const eligible = db.workOrdersPack.filter((p) =>
      p.status === "Done" && store.releaseApproved(p.id) && !received.has(String(p.id)));
    if (!eligible.length) return toast("No done pack WO with an Approved release to receive", "err");
    setCreating(true);
  }

  const cols: Col<FgReceipt>[] = [
    { label: "Receipt No", cls: "mono", render: (r) => <b>{r.receiptNo}</b> },
    { label: "Finish Good", cls: "mono", render: (r) => { const f = store.fgById(r.fgId); return r.kodeFg || (f ? f.kodeFG : (r.fgId || "-")); } },
    { label: "Batch / Lot", cls: "mono", render: (r) => r.batchLot || "-" },
    { label: "Campaign", cls: "mono", render: (r) => r.campaignNo || "-" },
    { label: "Received", cls: "num", render: (r) => `${Engine.fmtNum(r.qty, 0)} ${r.uom || ""}` },
    { label: "On hand", cls: "num", render: (r) => <b>{Engine.fmtNum(r.qtyOnHand, 0)}</b> },
    { label: "Backflush", cls: "num", render: (r) => `${r.backflush.length} line(s)` },
    {
      label: "",
      render: (r) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(r)}>View</Btn>
          <Btn onClick={() => printFgReceipt(r.receiptNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search receipt / finish good / batch…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="spacer" />
        <span className="hint">{db.fgReceipts.length} receipts</span>
        {canRcv && <Btn variant="primary" onClick={openEditor}>New FG receipt</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(r) => r.id}
        emptyText="No FG receipt yet. Receive an approved, done packing work order." />
      {creating && <ReceiptModal onClose={() => setCreating(false)} />}
      {viewing && <ReceiptView receipt={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function ReceiptModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const received = new Set(db.fgReceipts.map((r) => String(r.woPackId)).filter(Boolean));
  const packs = db.workOrdersPack.filter((p) =>
    p.status === "Done" && store.releaseApproved(p.id) && !received.has(String(p.id)));
  const [packId, setPackId] = useState("");
  const [qty, setQty] = useState("");
  const [batch, setBatch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [note, setNote] = useState("");

  const opts: [string, string][] = ([["", "(select an approved packing WO)"]] as [string, string][])
    .concat(packs.map((p) => {
      const f = store.fgById(p.fgId);
      return [p.id, `${p.woNo || p.id} · ${f ? f.kodeFG : (p.fgId || "-")} · yield ${Engine.fmtNum(p.actualYield, 0)} ${p.outputUnit || "pcs"} · ${p.campaignNo || "-"}`];
    }));

  const pack = packs.find((p) => String(p.id) === String(packId)) ?? null;
  const effQty = Number(qty) || Number(pack?.actualYield) || 0;
  const req = pack ? store.backflushRequirement(pack.fgId, effQty, pack.bulkWoId) : [];
  const preview = !pack
    ? "Pick an approved packing work order to preview the backflush."
    : req.length
      ? `Backflush will issue ${req.length} component line(s) FEFO (net of staging already dispensed).`
      : "No BOM / component requirement to backflush for this FG.";

  function receive() {
    if (!packId) return toast("Select a packing work order", "err");
    const res = store.createFgReceipt({
      woPackId: packId, qty: qty === "" ? null : Number(qty),
      batchLot: batch.trim(), expiry, note: note.trim(),
    });
    if ("error" in res) return toast(res.error, "err");
    toast(`FG receipt ${res.receipt.receiptNo} created - ${Engine.fmtNum(res.receipt.qty, 0)} ${res.receipt.uom} into Kartu Stock`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New FG receipt (FR-PR-02)" onClose={props.onClose}
      actions={[{ label: "Receive into FG stock", cls: "primary", onClick: receive }]}>
      <Field label="Approved packing WO" hint="Only a Done pack WO whose release (FR-QC-06) is Approved may be received.">
        <ComboBox options={opts} value={packId} placeholder="Type to search packing WO…" onChange={setPackId} />
      </Field>
      <div className="form-grid">
        <Field label="Received qty" hint="Defaults to the pack WO actual yield.">
          <TextInput type="number" step="1" min="0" placeholder="auto = actual yield" value={qty}
            onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="Batch / lot"><TextInput placeholder="auto from release / bulk code" value={batch} onChange={(e) => setBatch(e.target.value)} /></Field>
        <Field label="Expiry"><TextInput type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>
        <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <div className="hint" style={{ marginTop: 6 }}>{preview}</div>
    </Modal>
  );
}

function ReceiptView(props: { receipt: FgReceipt; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const r = props.receipt;
  const pack = r.woPackId ? db.workOrdersPack.find((p) => String(p.id) === String(r.woPackId)) ?? null : null;
  const rel = r.releaseId ? store.releaseById(r.releaseId) : null;
  const moves = store.fgLedgerFor(r.kodeFg).filter((x) => String(x.txn.fgReceiptId) === String(r.id));

  const bfCols: Col<FgReceipt["backflush"][number]>[] = [
    { label: "Material", cls: "mono", render: (b) => b.materialCode },
    { label: "Name", render: (b) => b.materialName },
    { label: "Section", render: (b) => <Tag>{b.section || "-"}</Tag> },
    { label: "Required", cls: "num", render: (b) => Engine.fmtNum(b.required) },
    { label: "Staged", cls: "num", render: (b) => Engine.fmtNum(b.dispensed) },
    { label: "Issued", cls: "num", render: (b) => Engine.fmtNum(b.issued || 0) },
    {
      label: "Short", cls: "num",
      render: (b) => (b.short || 0) > 0 ? <span style={{ color: "var(--red)" }}>{Engine.fmtNum(b.short || 0)}</span> : "-",
    },
    { label: "UoM", render: (b) => b.uom || "" },
  ];
  const mvCols: Col<{ txn: FgTxn; balance: number }>[] = [
    { label: "When", cls: "mono", render: (x) => x.txn.txnAt || "-" },
    { label: "Type", render: (x) => <Tag>{x.txn.txnType}</Tag> },
    { label: "Qty", cls: "num", render: (x) => Engine.fmtNum(x.txn.qty) },
    { label: "Balance", cls: "num", render: (x) => <b>{Engine.fmtNum(x.balance)}</b> },
  ];

  return (
    <Modal wide title={`FG receipt ${r.receiptNo}`} onClose={props.onClose}
      actions={[{ label: "Print FR-PR-02", onClick: () => { printFgReceipt(r.receiptNo, store.get()); props.onClose(); } }]}>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Finish Good</dt><dd className="mono">{r.kodeFg || r.fgId || "-"}</dd>
        <dt>Batch / lot</dt><dd className="mono">{r.batchLot || "-"}</dd>
        <dt>Campaign</dt><dd className="mono">{r.campaignNo || "-"}</dd>
        <dt>Received</dt><dd>{Engine.fmtNum(r.qty, 0)} {r.uom || ""}</dd>
        <dt>On hand</dt><dd>{Engine.fmtNum(r.qtyOnHand, 0)} {r.uom || ""}</dd>
        <dt>Expiry</dt><dd className="mono">{r.expiry || "-"}</dd>
        <dt>Produced at</dt><dd className="mono">{r.producedAt || "-"}</dd>
        <dt>Received by</dt><dd>{r.receivedBy || "-"}</dd>
        <dt>Source pack WO</dt><dd className="mono">{pack ? `${pack.woNo} (rendemen ${Engine.fmtNum(pack.rendemenPct, 2)}%)` : "-"}</dd>
        <dt>Release (FR-QC-06)</dt><dd className="mono">{rel ? `${rel.releaseNo} - ${rel.disposition}` : "-"}</dd>
        <dt>Note</dt><dd>{r.note || "-"}</dd>
      </dl>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>Backflush (component consumption, FEFO)</div>
      <DataTable cols={bfCols} rows={r.backflush} emptyText="No component backflushed (no BOM or nothing owing)." />
      <div style={{ fontWeight: 700, fontSize: 12.5, margin: "12px 0 4px" }}>FG ledger entries for this batch</div>
      <DataTable cols={mvCols} rows={moves} emptyText="No ledger entry." />
    </Modal>
  );
}

/* ---------------- 2. Kartu Stock Barang Jadi ---------------- */

function KartuFgTab() {
  const db = useDb();
  const store = useStore();
  const [code, setCode] = useState("");

  const byCode: Record<string, string> = {};
  db.fgReceipts.forEach((r) => { if (r.kodeFg) byCode[r.kodeFg] = r.fgId; });
  const opts: [string, string][] = ([["", "(select a finish good)"]] as [string, string][])
    .concat(Object.keys(byCode).sort().map((c) => {
      const f = store.fgById(byCode[c]);
      return [c, `${c}${f && f.deskripsi ? " - " + f.deskripsi : ""}  (SOH ${Engine.fmtNum(store.fgSoh(c), 0)})`];
    }));

  const soh = code ? store.fgSoh(code) : 0;
  const reserved = db.deliveryLines.reduce((a, l) => {
    const d = store.deliveryById(l.doId);
    return d && d.status === "Open" && l.kodeFg === code ? a + (Number(l.qty) || 0) : a;
  }, 0);
  const rows = code ? store.fgLedgerFor(code) : [];

  const cols: Col<{ txn: FgTxn; balance: number }>[] = [
    { label: "When", cls: "mono", render: (x) => x.txn.txnAt || "-" },
    { label: "Type", render: (x) => <Tag>{x.txn.txnType}</Tag> },
    {
      label: "Batch", cls: "mono",
      render: (x) => { const r = x.txn.fgReceiptId ? store.fgReceiptById(x.txn.fgReceiptId) : null; return r ? (r.batchLot || "-") : "-"; },
    },
    { label: "Ref", cls: "mono", render: (x) => `${x.txn.refType || ""}${x.txn.refId ? " " + x.txn.refId : ""}` },
    {
      label: "In / Out", cls: "num",
      render: (x) => {
        const n = Number(x.txn.qty) || 0;
        return n < 0
          ? <span style={{ color: "var(--red)" }}>{Engine.fmtNum(n, 0)}</span>
          : <span style={{ color: "var(--green)" }}>+{Engine.fmtNum(n, 0)}</span>;
      },
    },
    { label: "Balance", cls: "num", render: (x) => <b>{Engine.fmtNum(x.balance, 0)}</b> },
    { label: "Note", render: (x) => x.txn.note || "" },
  ];

  return (
    <div style={{ padding: "0 10px 10px" }}>
      <Field label="Finish Good" hint="FG SOH is derived from the append-only ledger - there is no opening balance; stock only enters via an FR-PR-02 receipt.">
        <ComboBox options={opts} value={code} placeholder="Type to search finish good…" onChange={setCode} />
      </Field>
      {!code ? (
        <div className="hint" style={{ color: "var(--muted)", marginTop: 8 }}>
          Pick a finish good to see its Kartu Stock Barang Jadi.
        </div>
      ) : (
        <>
          <dl className="kv" style={{ margin: "6px 0 10px" }}>
            <dt>Finished-goods SOH</dt><dd>{Engine.fmtNum(soh, 0)} pcs</dd>
            <dt>Reserved on open Surat Jalan</dt><dd>{Engine.fmtNum(reserved, 0)} pcs</dd>
            <dt>Available to ship</dt><dd>{Engine.fmtNum(Math.max(0, Engine.round4(soh - reserved)), 0)} pcs</dd>
          </dl>
          <DataTable cols={cols} rows={rows} emptyText="No finished-goods movement for this kode." />
        </>
      )}
    </div>
  );
}

/* ---------------- 3. Surat Jalan (delivery orders) ---------------- */

function SjTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canDel = rbac.canDeliver();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<DeliveryOrder | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.deliveryOrders.filter((d) => {
    if (status && d.status !== status) return false;
    if (!needle) return true;
    const so = d.soId ? store.soById(d.soId) : null;
    return `${d.sjNo} ${d.customerName} ${d.kodeFg} ${so ? so.noSo : d.soId}`.toLowerCase().includes(needle);
  });

  function openEditor() {
    const sos = db.salesOrders.filter((so) => so.status === "Confirmed" && store.soRemainingQty(so.id) > 0);
    if (!sos.length) return toast("No confirmed sales order with remaining qty to deliver", "err");
    setCreating(true);
  }

  function closeSj(d: DeliveryOrder) {
    confirm(`Close Surat Jalan ${d.sjNo} (${Engine.fmtNum(store.deliveryQty(d.id), 0)} pcs of ${d.kodeFg})? ` +
      "This draws the FG lots down FIFO, posts the ISSUE to the Kartu Stock Barang Jadi and closes the sales order once fully delivered.", () => {
      if (store.closeDeliveryOrder(d.id)) toast("Surat Jalan closed - stock shipped", "ok");
      else toast("Close not allowed for your role", "err");
    }, "Close & ship");
  }
  function voidSj(d: DeliveryOrder) {
    confirm(`Void Surat Jalan ${d.sjNo}? The reserved finished-goods stock is released.`, () => {
      if (store.voidDeliveryOrder(d.id)) toast("Surat Jalan voided", "ok");
      else toast("Void not allowed for your role", "err");
    }, "Void SJ");
  }

  const cols: Col<DeliveryOrder>[] = [
    { label: "Surat Jalan", cls: "mono", render: (d) => <b>{d.sjNo}</b> },
    { label: "Sales Order", cls: "mono", render: (d) => { const so = d.soId ? store.soById(d.soId) : null; return so ? so.noSo : (d.soId || "-"); } },
    { label: "Customer", render: (d) => d.customerName || "-" },
    { label: "Finish Good", cls: "mono", render: (d) => { const f = store.fgById(d.fgId); return d.kodeFg || (f ? f.kodeFG : (d.fgId || "-")); } },
    { label: "Qty", cls: "num", render: (d) => Engine.fmtNum(store.deliveryQty(d.id), 0) },
    { label: "Delivered", cls: "mono", render: (d) => d.deliveredAt || "-" },
    { label: "Status", render: (d) => doPill(d.status) },
    {
      label: "",
      render: (d) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(d)}>View</Btn>
          {canDel && d.status === "Open" && rbac.transitionsFrom("deliveryOrder", "Open").map((t) =>
            t.to === "Closed"
              ? <Btn key={t.to} variant="primary" onClick={() => closeSj(d)}>Close / ship</Btn>
              : <Btn key={t.to} variant="danger" onClick={() => voidSj(d)}>Void</Btn>,
          )}
          <Btn onClick={() => printSuratJalan(d.sjNo, store.get())}>Print SJ</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search SJ / SO / customer…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Open", "Open"], ["Closed", "Closed"], ["Void", "Void"]]} />
        <div className="spacer" />
        <span className="hint">{db.deliveryOrders.length} documents</span>
        {canDel && <Btn variant="primary" onClick={openEditor}>New Surat Jalan</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(d) => d.id}
        emptyText="No Surat Jalan yet. Ship a confirmed sales order from finished-goods stock." />
      {creating && <SjModal onClose={() => setCreating(false)} />}
      {viewing && <SjView order={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function SjModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const sos = db.salesOrders.filter((so) => so.status === "Confirmed" && store.soRemainingQty(so.id) > 0);
  const [soId, setSoId] = useState("");
  const [qty, setQty] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [note, setNote] = useState("");

  const opts: [string, string][] = ([["", "(select a confirmed sales order)"]] as [string, string][])
    .concat(sos.map((so) => {
      const cust = so.customerId ? store.customerById(so.customerId) : null;
      const f = store.fgById(so.fgId);
      return [so.id, `${so.noSo} · ${cust ? cust.name : "-"} · ${f ? f.kodeFG : (so.fgId || "-")} · remaining ${Engine.fmtNum(store.soRemainingQty(so.id), 0)}`];
    }));

  const so = sos.find((s) => String(s.id) === String(soId)) ?? null;
  const hint = so
    ? `FG available for ${(() => { const f = store.fgById(so.fgId); return f ? f.kodeFG : (so.fgId || "-"); })()}: ${Engine.fmtNum(store.fgSoh(store.fgById(so.fgId)?.kodeFG ?? so.fgId), 0)} pcs. The Surat Jalan FIFO-picks released FG batches; closing it draws the stock down.`
    : "";

  function pickSo(id: string) {
    setSoId(id);
    const s = sos.find((x) => String(x.id) === String(id));
    if (s) setQty(String(store.soRemainingQty(s.id)));
  }

  function create() {
    if (!soId) return toast("Select a sales order", "err");
    const res = store.createDeliveryOrder({
      soId, qty: Number(qty) || 0, vehicle: vehicle.trim(), driver: driver.trim(), note: note.trim(),
    });
    if ("error" in res) return toast(res.error, "err");
    toast(`Surat Jalan ${res.do.sjNo} created` +
      (res.short > 0 ? ` - WARNING short ${Engine.fmtNum(res.short, 0)} pcs (insufficient FG stock)` : ""),
      res.short > 0 ? "err" : "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New Surat Jalan" onClose={props.onClose}
      actions={[{ label: "Create Surat Jalan", cls: "primary", onClick: create }]}>
      <Field label="Sales order" hint="Only a Confirmed SO with remaining quantity may be delivered.">
        <ComboBox options={opts} value={soId} placeholder="Type to search sales order…" onChange={pickSo} />
      </Field>
      <div className="form-grid">
        <Field label="Ship qty" hint="Defaults to the SO remaining quantity.">
          <TextInput type="number" step="1" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="Vehicle"><TextInput placeholder="B 1234 XYZ" value={vehicle} onChange={(e) => setVehicle(e.target.value)} /></Field>
        <Field label="Driver"><TextInput placeholder="Driver name" value={driver} onChange={(e) => setDriver(e.target.value)} /></Field>
        <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <div className="hint" style={{ marginTop: 6 }}>{hint}</div>
    </Modal>
  );
}

function SjView(props: { order: DeliveryOrder; onClose(): void }) {
  const store = useStore();
  const d = props.order;
  const so = d.soId ? store.soById(d.soId) : null;
  const lines = store.deliveryLinesFor(d.id);

  const cols: Col<DeliveryLine>[] = [
    { label: "Batch / Lot", cls: "mono", render: (l) => l.batchLot || "-" },
    { label: "Kode FG", cls: "mono", render: (l) => l.kodeFg || "-" },
    { label: "Qty", cls: "num", render: (l) => Engine.fmtNum(l.qty, 0) },
    { label: "UoM", render: (l) => l.uom || "pcs" },
    {
      label: "FG receipt", cls: "mono",
      render: (l) => { const r = l.fgReceiptId ? store.fgReceiptById(l.fgReceiptId) : null; return r ? r.receiptNo : "-"; },
    },
  ];

  return (
    <Modal wide title={`Surat Jalan ${d.sjNo}`} onClose={props.onClose}
      actions={[{ label: "Print SJ", onClick: () => { printSuratJalan(d.sjNo, store.get()); props.onClose(); } }]}>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Status</dt><dd>{doPill(d.status)}</dd>
        <dt>Sales Order</dt><dd className="mono">{so ? `${so.noSo} [${so.status}]` : (d.soId || "-")}</dd>
        <dt>Customer</dt><dd>{d.customerName || "-"}</dd>
        <dt>Finish Good</dt><dd className="mono">{d.kodeFg || d.fgId || "-"}</dd>
        <dt>Total qty</dt><dd>{Engine.fmtNum(store.deliveryQty(d.id), 0)} pcs</dd>
        <dt>Vehicle</dt><dd className="mono">{d.vehicle || "-"}</dd>
        <dt>Driver</dt><dd>{d.driver || "-"}</dd>
        <dt>Delivered at</dt><dd className="mono">{d.deliveredAt || "-"}</dd>
        <dt>Note</dt><dd>{d.note || "-"}</dd>
      </dl>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>Picked FG batches (FIFO)</div>
      <DataTable cols={cols} rows={lines} emptyText="No pick line." />
    </Modal>
  );
}
