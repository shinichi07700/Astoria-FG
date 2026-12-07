import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { InventoryLot, Staging } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printStagingPick, printStagingTag } from "./print";

const SUB = "Receive-driven inventory: quarantine lots with a QA release gate, the Kartu Stock ledger (SOH derived from receipts/issues), and FEFO staging pick lists that allocate stock to a work order.";

function lotPill(status: string) {
  const cls = status === "Released" ? "aktif" : status === "Rejected" ? "nonaktif" : "pending";
  return <span className={"pill " + cls}>{status || "Quarantine"}</span>;
}
function stgPill(status: string) {
  const cls = status === "Dispensed" ? "aktif" : status === "Cancelled" ? "nonaktif" : "info";
  return <span className={"pill " + cls}>{status || "Reserved"}</span>;
}

type Tab = "lots" | "kartu" | "staging";

export function WarehousePage() {
  const [tab, setTab] = useState<Tab>("lots");
  return (
    <>
      <PageHead title="Warehouse" sub={SUB} />
      <Card
        title={tab === "lots" ? "Inventory lots (QA release gate)" : tab === "kartu" ? "Kartu Stock (stock ledger)" : "Staging pick lists (FR-PP-01 / FR-PP-04 / FR-PP-10)"}
        tight
        actions={
          <>
            <Chip active={tab === "lots"} onClick={() => setTab("lots")}>Lots</Chip>
            <Chip active={tab === "kartu"} onClick={() => setTab("kartu")}>Kartu Stock</Chip>
            <Chip active={tab === "staging"} onClick={() => setTab("staging")}>Staging</Chip>
          </>
        }>
        {tab === "lots" ? <LotsTab /> : tab === "kartu" ? <KartuTab /> : <StagingTab />}
      </Card>
    </>
  );
}

function LotsTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canQA = rbac.canReleaseLot();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [viewing, setViewing] = useState<InventoryLot | null>(null);

  const needle = q.trim().toLowerCase();
  const rows = db.inventoryLots.filter((l) => {
    if (status && l.status !== status) return false;
    if (!needle) return true;
    return `${l.lotNo} ${l.materialCode} ${l.materialName} ${l.coaRef} ${l.halalRef}`.toLowerCase().includes(needle);
  });

  function release(lot: InventoryLot, to: "Released" | "Rejected") {
    const verb = to === "Released" ? "Release" : "Reject";
    confirm(`${verb} lot ${lot.lotNo || lot.id} (${lot.materialCode}, ${Engine.fmtNum(lot.qty)} ${lot.uom})?` +
      (to === "Rejected" ? " Rejected stock is written off the ledger." : " Released lots become available for staging."), () => {
      if (store.setLotStatus(lot.id, to)) toast(`Lot ${to.toLowerCase()}`, "ok");
      else toast("QA disposition not allowed for your role", "err");
    }, `${verb} lot`);
  }

  const cols: Col<InventoryLot>[] = [
    { label: "Lot / No. Analisa", cls: "mono", render: (l) => <b>{l.lotNo || l.id}</b> },
    { label: "Material", cls: "mono", render: (l) => l.materialCode },
    { label: "Name", render: (l) => l.materialName },
    { label: "On hand", cls: "num", render: (l) => `${Engine.fmtNum(l.qty)} ${l.uom}` },
    { label: "Received", cls: "mono", render: (l) => l.receivedAt || "-" },
    { label: "Expiry", cls: "mono", render: (l) => l.expiry || "-" },
    { label: "COA / Halal", render: (l) => [l.coaRef, l.halalRef].filter(Boolean).join(" · ") || "-" },
    { label: "Status", render: (l) => lotPill(l.status) },
    {
      label: "",
      render: (l) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(l)}>View</Btn>
          {canQA && l.status === "Quarantine" && (
            <>
              <Btn variant="primary" onClick={() => release(l, "Released")}>Release</Btn>
              <Btn variant="danger" onClick={() => release(l, "Rejected")}>Reject</Btn>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search lot / material / supplier ref…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Quarantine", "Quarantine"], ["Released", "Released"], ["Rejected", "Rejected"]]} />
        <div className="spacer" />
        <span className="hint">{db.inventoryLots.length} lots{canQA ? "" : " · QA disposition read-only for your role"}</span>
      </div>
      <DataTable cols={cols} rows={rows} getKey={(l) => l.id}
        emptyText="No inventory lot yet. Receive a purchase order line to create one." />
      {viewing && <LotView lot={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function LotView(props: { lot: InventoryLot; onClose(): void }) {
  const store = useStore();
  const { lot } = props;
  const po = lot.poId ? store.poById(lot.poId) : null;
  const moves = store.ledgerFor(lot.materialCode).filter((x) => x.txn.lotId === lot.id);
  const cols: Col<{ txn: { txnAt: string; txnType: string; qty: number; refType: string; refId: string }; balance: number }>[] = [
    { label: "When", cls: "mono", render: (x) => x.txn.txnAt || "-" },
    { label: "Type", render: (x) => <Tag>{x.txn.txnType}</Tag> },
    { label: "Qty", cls: "num", render: (x) => Engine.fmtNum(x.txn.qty) },
    { label: "Ref", cls: "mono", render: (x) => `${x.txn.refType}${x.txn.refId ? " " + x.txn.refId : ""}` },
  ];
  return (
    <Modal wide title={`Lot ${lot.lotNo || lot.id}`} onClose={props.onClose} actions={[]}>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Status</dt><dd>{lotPill(lot.status)}</dd>
        <dt>Material</dt><dd className="mono">{lot.materialCode} - {lot.materialName}</dd>
        <dt>On hand</dt><dd>{Engine.fmtNum(lot.qty)} {lot.uom}</dd>
        <dt>Received qty</dt><dd>{Engine.fmtNum(lot.qtyReceived)} {lot.uom}</dd>
        <dt>Received</dt><dd className="mono">{lot.receivedAt || "-"}</dd>
        <dt>Expiry</dt><dd className="mono">{lot.expiry || "-"}</dd>
        <dt>Source PO</dt><dd className="mono">{po ? `${po.poNo} / ${po.supplier || "-"}` : "-"}</dd>
        <dt>COA ref</dt><dd>{lot.coaRef || "-"}</dd>
        <dt>Halal ref</dt><dd>{lot.halalRef || "-"}</dd>
        <dt>MSDS ref</dt><dd>{lot.msdsRef || "-"}</dd>
        <dt>Note</dt><dd>{lot.note || "-"}</dd>
      </dl>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>Lot movement</div>
      <DataTable cols={cols} rows={moves} getKey={(x) => x.txn.refId + x.txn.txnAt} emptyText="No movement on this lot." />
    </Modal>
  );
}

function KartuTab() {
  const db = useDb();
  const store = useStore();
  const [code, setCode] = useState("");
  const mats = db.materials.slice().sort((a, b) => a.code.localeCompare(b.code));
  const opts: [string, string][] = ([["", "(select a material)"]] as [string, string][])
    .concat(mats.map((m) => [m.code, `${m.code} - ${m.name} (${m.unit})`]));
  const m = store.matMap()[code];
  const rows = code ? store.ledgerFor(code) : [];
  const unit = m?.unit ?? "";
  const cols: Col<{ txn: { txnAt: string; txnType: string; lotId: string; refType: string; refId: string; qty: number; note: string }; balance: number }>[] = [
    { label: "When", cls: "mono", render: (x) => x.txn.txnAt || "-" },
    { label: "Type", render: (x) => <Tag>{x.txn.txnType}</Tag> },
    {
      label: "Lot", cls: "mono",
      render: (x) => { const l = x.txn.lotId ? store.lotById(x.txn.lotId) : null; return l ? (l.lotNo || l.id) : "-"; },
    },
    { label: "Ref", cls: "mono", render: (x) => `${x.txn.refType}${x.txn.refId ? " " + x.txn.refId : ""}` },
    {
      label: "In / Out", cls: "num",
      render: (x) => (x.txn.qty < 0
        ? <span style={{ color: "var(--red)" }}>{Engine.fmtNum(x.txn.qty)}</span>
        : <span style={{ color: "var(--green)" }}>+{Engine.fmtNum(x.txn.qty)}</span>),
    },
    { label: "Balance", cls: "num", render: (x) => <b>{Engine.fmtNum(x.balance)}</b> },
    { label: "Note", render: (x) => x.txn.note },
  ];
  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <div style={{ minWidth: 360 }}>
          <ComboBox options={opts} value={code} placeholder="Type to search material…" onChange={setCode} />
        </div>
      </div>
      {!code ? (
        <div className="hint" style={{ padding: "10px 12px" }}>Pick a material to see its Kartu Stock.</div>
      ) : (
        <div style={{ padding: "0 10px 10px" }}>
          <dl className="kv" style={{ margin: "6px 0 10px" }}>
            <dt>Stock on hand (SOH)</dt><dd>{Engine.fmtNum(store.sohOf(code))} {unit}</dd>
            <dt>Opening balance</dt><dd>{Engine.fmtNum(store.openingOf(code))} {unit}</dd>
            <dt>Allocated (reserved)</dt><dd>{Engine.fmtNum(store.allocatedOf(code))} {unit}</dd>
            <dt>Available (SOH - allocated)</dt><dd>{Engine.fmtNum(store.availableOf(code))} {unit}</dd>
          </dl>
          <DataTable cols={cols} rows={rows} getKey={(x) => x.txn.refId + x.txn.txnAt}
            emptyText="No ledger entry - the opening balance is the current SOH." />
        </div>
      )}
    </>
  );
}

interface PendingPick { materialCode: string; materialName: string; qty: number; uom: string }

function StagingTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canStage = rbac.canStage();
  const [woId, setWoId] = useState("");
  const [docType, setDocType] = useState<"FR-PP-01" | "FR-PP-04">("FR-PP-01");
  const [matCode, setMatCode] = useState("");
  const [qty, setQty] = useState("");
  const [pending, setPending] = useState<PendingPick[]>([]);

  const wos = db.workOrdersBulk.filter((w) => w.status === "Planned" || w.status === "Released");
  const woOpts: [string, string][] = ([["", "(no work order / manual pick)"]] as [string, string][])
    .concat(wos.map((w) => {
      const f = store.fgById(w.fgId);
      return [w.id, `${w.campaignNo || w.woNo} · batch ${w.batchSeq} · ${f ? f.kodeFG : (w.fgId || "-")} · ${Engine.fmtNum(w.plannedKg, 0)} kg`] as [string, string];
    }));
  const mats = db.materials.slice().sort((a, b) => a.code.localeCompare(b.code));
  const matOpts: [string, string][] = ([["", "(select a material)"]] as [string, string][])
    .concat(mats.map((m) => [m.code, `${m.code} - ${m.name} (${m.unit})  avail ${Engine.fmtNum(store.availableOf(m.code))}`] as [string, string]));

  function addLine() {
    if (!matCode) return toast("Select a material", "err");
    const n = Number(qty) || 0;
    if (n <= 0) return toast("Quantity must be positive", "err");
    const m = store.matMap()[matCode];
    setPending([...pending, { materialCode: matCode, materialName: m?.name ?? "", qty: n, uom: m?.unit ?? "" }]);
    setQty("");
  }

  function createPick() {
    if (!canStage) return toast("Only Warehouse / Production may stage materials", "err");
    if (!pending.length) return toast("Add at least one pick line", "err");
    const wo = woId ? db.workOrdersBulk.find((w) => w.id === woId) : null;
    let picks: ReturnType<typeof store.fefoPick>["picks"] = [];
    const shortages: string[] = [];
    pending.forEach((p) => {
      const r = store.fefoPick(p.materialCode, p.qty);
      picks = picks.concat(r.picks);
      if (r.short > 0) shortages.push(`${p.materialCode} short ${Engine.fmtNum(r.short)} ${p.uom}`);
    });
    if (!picks.length) return toast("No Released lot with free stock to pick - release quarantine stock first", "err");
    const res = store.createStaging({
      woId: wo ? wo.id : "", campaignNo: wo ? wo.campaignNo : "", fgId: wo ? wo.fgId : "",
      docType, picks, date: Engine.todayISO(),
    });
    setPending([]);
    toast(`Staging ${res.stagingNo} created (${res.count} line(s))` +
      (shortages.length ? ` - WARNING: ${shortages.join("; ")}` : ""), shortages.length ? "err" : "ok");
  }

  const pendCols: Col<PendingPick>[] = [
    { label: "Material", cls: "mono", render: (p) => p.materialCode },
    { label: "Name", render: (p) => p.materialName },
    { label: "Qty", cls: "num", render: (p) => `${Engine.fmtNum(p.qty)} ${p.uom}` },
    {
      label: "",
      render: (p) => (
        <Btn variant="danger" onClick={() => setPending(pending.filter((x) => x !== p))}>Remove</Btn>
      ),
    },
  ];

  const stgCols: Col<Staging>[] = [
    { label: "Staging No", cls: "mono", render: (s) => <b>{s.stagingNo}</b> },
    { label: "Doc", render: (s) => <Tag>{s.docType}</Tag> },
    { label: "Material", cls: "mono", render: (s) => s.materialCode },
    { label: "Lot", cls: "mono", render: (s) => s.lotNo || "-" },
    { label: "Qty", cls: "num", render: (s) => `${Engine.fmtNum(s.qty)} ${s.uom}` },
    { label: "Campaign", cls: "mono", render: (s) => s.campaignNo || "-" },
    { label: "Status", render: (s) => stgPill(s.status) },
    {
      label: "",
      render: (s) => (
        <div className="btn-row">
          {canStage && s.status === "Reserved" && (
            <>
              <Btn variant="primary" onClick={() => dispense(s)}>Dispense</Btn>
              <Btn variant="danger" onClick={() => confirm(`Cancel staging line ${s.stagingNo} / ${s.materialCode}? The reservation is released.`, () => {
                if (store.cancelStaging(s.id)) toast("Reservation cancelled", "ok");
              }, "Cancel staging")}>Cancel</Btn>
            </>
          )}
          <Btn onClick={() => printStagingPick(s.stagingNo, store.get())}>Pick list</Btn>
          <Btn onClick={() => printStagingTag(s, store.get())}>Tag (FR-PP-10)</Btn>
        </div>
      ),
    },
  ];

  function dispense(s: Staging) {
    confirm(`Dispense ${Engine.fmtNum(s.qty)} ${s.uom} of ${s.materialCode} from lot ${s.lotNo || "-"}? This posts the ISSUE to the ledger and prints the FR-PP-10 tag.`, () => {
      if (store.dispenseStaging(s.id)) {
        toast("Dispensed - FR-PP-10 tag ready", "ok");
        const updated = store.stagingById(s.id);
        if (updated) printStagingTag(updated, store.get());
      } else toast("Dispense failed", "err");
    }, "Dispense & weigh");
  }

  return (
    <div style={{ padding: "0 10px 10px" }}>
      <div className="form-grid">
        <Field label="Work order / campaign" hint="Optional - links the allocation to a bulk batch for traceability.">
          <ComboBox options={woOpts} value={woId} placeholder="Type to search work order…" onChange={setWoId} />
        </Field>
        <Field label="Document type">
          <Select value={docType} onChange={(v) => setDocType(v as "FR-PP-01" | "FR-PP-04")}
            options={[["FR-PP-01", "FR-PP-01 (raw material)"], ["FR-PP-04", "FR-PP-04 (packaging)"]]} />
        </Field>
      </div>
      <div className="toolbar" style={{ margin: "4px 0" }}>
        <div style={{ minWidth: 320 }}>
          <ComboBox options={matOpts} value={matCode} placeholder="Material to stage…" onChange={setMatCode} />
        </div>
        <TextInput type="number" step="0.0001" min="0" style={{ width: 140 }} value={qty}
          onChange={(e) => setQty(e.target.value)} />
        <Btn onClick={addLine}>Add pick line</Btn>
        <div className="spacer" />
        {canStage && <Btn variant="primary" onClick={createPick}>Create staging pick list</Btn>}
      </div>
      <div className="hint" style={{ marginBottom: 4 }}>
        {pending.length ? `${pending.length} pick line(s) ready - stock is allocated FEFO across released lots.` : ""}
      </div>
      <DataTable cols={pendCols} rows={pending} emptyText="No pick line added yet." />
      <div style={{ fontWeight: 700, fontSize: 12.5, margin: "12px 0 4px" }}>Staged lines</div>
      <DataTable cols={stgCols} rows={db.stagings} getKey={(s) => s.id} emptyText="No staging pick list yet." />
    </div>
  );
}
