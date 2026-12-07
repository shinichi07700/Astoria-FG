import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { BtipTransfer, WorkOrderBulk, WorkOrderPack, WoBulkPhase } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select,
  TextArea, TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printBmr, printBtip, printPackWo } from "./print";

const SUB = "Execute the campaign: record BMR mixing phases (FR-QA-12 / FR-PR-23) against the released bulk work orders, log BTIP vessel-to-hopper transfers (FR-PR-21/22), then run filling & packing (FR-QA-13) with a rendemen check. QA line clearances gate each step.";

type Tab = "bulk" | "btip" | "pack";

function woPill(status: string) {
  const cls = status === "Done" ? "aktif" : status === "Void" ? "nonaktif" : status === "Planned" ? "pending" : "info";
  return <span className={"pill " + cls}>{status || "Planned"}</span>;
}
function btipPill(status: string) {
  const cls = status === "Confirmed" ? "aktif" : status === "Void" ? "nonaktif" : "pending";
  return <span className={"pill " + cls}>{status || "Draft"}</span>;
}
function rendemenCell(pct: number) {
  const bad = pct > 0 && (pct < 95 || pct > 100);
  return <b style={{ color: bad ? "var(--red)" : "var(--green)" }}>{Engine.fmtNum(pct, 2)} %</b>;
}

export function ProductionPage() {
  const [tab, setTab] = useState<Tab>("bulk");
  const db = useDb();
  const rbac = useRbac();
  return (
    <>
      <PageHead title="Production" sub={SUB} />
      <Card
        title={tab === "bulk" ? "Bulk work orders (BMR mixing FR-QA-12 / FR-PR-23)"
          : tab === "btip" ? "BTIP bulk transfer (FR-PR-21 / FR-PR-22)"
          : "Packing work orders (BMR filling & packing FR-QA-13)"}
        tight
        actions={
          <>
            <Chip active={tab === "bulk"} onClick={() => setTab("bulk")}>Bulk work orders (BMR mixing)</Chip>
            <Chip active={tab === "btip"} onClick={() => setTab("btip")}>BTIP transfer</Chip>
            <Chip active={tab === "pack"} onClick={() => setTab("pack")}>Pack work orders</Chip>
          </>
        }>
        {tab === "bulk" ? <BulkTab /> : tab === "btip" ? <BtipTab /> : <PackTab />}
      </Card>
      {!rbac.canProduce() && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - production execution is run by Production.
        </div>
      )}
    </>
  );
}

/* ---------------- 1. bulk work orders + BMR phases ---------------- */

function BulkTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<WorkOrderBulk | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.workOrdersBulk.filter((w) => {
    if (status && w.status !== status) return false;
    if (!needle) return true;
    const f = store.fgById(w.fgId);
    return `${w.campaignNo} ${w.woNo} ${f ? f.kodeFG : w.fgId} ${w.bulkCode}`.toLowerCase().includes(needle);
  });

  function transition(w: WorkOrderBulk, to: string) {
    if (to === "InProgress" && !store.clearancePassed(w.id, "FR-QA-21")) {
      toast("FR-QA-21 mixing line clearance must be Passed first (QA / QC page)", "err");
      return;
    }
    if (store.transitionBulkWo(w.id, to)) toast(`Bulk WO ${to}`, "ok");
    else toast("Transition not allowed for your role", "err");
  }

  const cols: Col<WorkOrderBulk>[] = [
    { label: "Campaign / WO", cls: "mono", render: (w) => <b>{w.campaignNo || w.woNo}</b> },
    { label: "Batch", cls: "num", render: (w) => String(w.batchSeq) },
    { label: "Finish Good", cls: "mono", render: (w) => { const f = store.fgById(w.fgId); return f ? f.kodeFG : (w.fgId || "-"); } },
    { label: "Bulk code", cls: "mono", render: (w) => w.bulkCode || "-" },
    { label: "Planned kg", cls: "num", render: (w) => Engine.fmtNum(w.plannedKg, 2) },
    { label: "Mixer", render: (w) => store.mixerById(w.mixerId)?.name ?? (w.mixerId || "-") },
    {
      label: "FR-QA-21",
      render: (w) => store.clearancePassed(w.id, "FR-QA-21")
        ? <span className="pill aktif">Passed</span>
        : <span className="pill pending">Open</span>,
    },
    { label: "Status", render: (w) => woPill(w.status) },
    {
      label: "",
      render: (w) => (
        <div className="btn-row">
          <Btn onClick={() => setEditing(w)}>BMR</Btn>
          {rbac.transitionsFrom("workOrderBulk", w.status).map((t) => (
            <Btn key={t.to} variant={t.to === "Void" ? "danger" : "primary"} onClick={() => transition(w, t.to)}>{t.to}</Btn>
          ))}
          <Btn onClick={() => printBmr(w.id, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search campaign / WO / FG…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Planned", "Planned"], ["Released", "Released"], ["InProgress", "InProgress"], ["Done", "Done"], ["Void", "Void"]]} />
        <div className="spacer" />
        <span className="hint">{db.workOrdersBulk.length} batches</span>
      </div>
      <DataTable cols={cols} rows={rows} getKey={(w) => w.id}
        emptyText="No bulk work order yet. Run PPIC netting to emit the campaign batches." />
      {editing && <BmrModal wo={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function emptyPhase(): WoBulkPhase {
  return {
    id: "", woId: "", phaseNo: 0, phaseName: "", materialCode: "", materialName: "",
    theoreticalKg: 0, actualKg: 0, vessel: "", homogenizerHz: 0, temperatureC: 0,
    startedAt: "", endedAt: "", operator: "", note: "",
  };
}

function BmrModal(props: { wo: WorkOrderBulk; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canProduce = rbac.canProduce();
  const wo = db.workOrdersBulk.find((w) => w.id === props.wo.id) ?? props.wo;
  const phases = store.phasesFor(wo.id);
  const f = store.fgById(wo.fgId);
  const [draft, setDraft] = useState<WoBulkPhase>({ ...emptyPhase(), woId: wo.id });

  const totT = phases.reduce((a, p) => a + (Number(p.theoreticalKg) || 0), 0);
  const totA = phases.reduce((a, p) => a + (Number(p.actualKg) || 0), 0);

  const matOpts: [string, string][] = ([["", "(material)"]] as [string, string][])
    .concat(db.materials.slice().sort((a, b) => a.code.localeCompare(b.code))
      .map((m) => [m.code, `${m.code} - ${m.name || ""}`]));

  function patch(p: Partial<WoBulkPhase>) { setDraft((d) => ({ ...d, ...p })); }

  function addPhase() {
    if (!canProduce) return toast("Only Production may record BMR phases", "err");
    const mat = store.matMap()[draft.materialCode];
    store.saveBulkPhase({
      ...draft,
      id: store.uid("PH"),
      woId: wo.id,
      phaseNo: Number(draft.phaseNo) || phases.length + 1,
      materialCode: draft.materialCode || "",
      materialName: mat ? mat.name : "",
    }, true, null);
    setDraft({ ...emptyPhase(), woId: wo.id });
  }

  function seedFromBom() {
    if (!canProduce) return toast("Only Production may record BMR phases", "err");
    const bom = store.bomByFg(wo.fgId);
    if (!bom) return toast("No production BOM for this FG", "err");
    const formula = bom.items.filter((it) => it.section === "FORMULA");
    if (!formula.length) return toast("BOM has no FORMULA lines", "err");
    const existing = phases.length;
    formula.forEach((it, i) => {
      const n = existing + i + 1;
      store.saveBulkPhase({
        ...emptyPhase(),
        id: store.uid("PH"),
        woId: wo.id,
        phaseNo: n,
        phaseName: `Phase ${n}`,
        materialCode: it.materialCode || "",
        materialName: store.matMap()[it.materialCode]?.name ?? "",
        theoreticalKg: Engine.round4((Number(it.pct) || 0) / 100 * (Number(wo.plannedKg) || 0)),
        note: `Seeded from BOM (${Engine.fmtNum(it.pct, 2)}%)`,
      }, true, null);
    });
    toast(`Seeded ${formula.length} theoretical phase(s) from the BOM`, "ok");
  }

  function setActual(p: WoBulkPhase, value: string) {
    store.saveBulkPhase({ ...p, actualKg: Number(value) || 0 }, false, p.id);
  }

  function del(p: WoBulkPhase) {
    confirm(`Delete BMR phase ${p.phaseNo} (${p.materialCode || p.phaseName})?`, () => {
      store.deleteBulkPhase(p.id);
    }, "Delete phase");
  }

  const phaseCols: Col<WoBulkPhase>[] = [
    { label: "#", cls: "num", render: (p) => String(p.phaseNo) },
    { label: "Phase", render: (p) => p.phaseName || "-" },
    { label: "Material", cls: "mono", render: (p) => p.materialCode || "-" },
    { label: "Theoretical kg", cls: "num", render: (p) => Engine.fmtNum(p.theoreticalKg) },
    {
      label: "Actual kg", cls: "num",
      render: (p) => canProduce
        ? <TextInput type="number" step="0.0001" style={{ width: 110 }} defaultValue={String(p.actualKg || "")}
            onBlur={(e) => setActual(p, e.target.value)} />
        : Engine.fmtNum(p.actualKg),
    },
    { label: "Vessel", render: (p) => p.vessel || "-" },
    { label: "Hz / °C", cls: "num", render: (p) => `${Engine.fmtNum(p.homogenizerHz, 1)} / ${Engine.fmtNum(p.temperatureC, 1)}` },
    { label: "Operator", render: (p) => p.operator || "-" },
    {
      label: "",
      render: (p) => canProduce ? <Btn variant="danger" onClick={() => del(p)}>Del</Btn> : null,
    },
  ];

  const actions = [
    ...(canProduce ? [{ label: "Seed phases from BOM", onClick: seedFromBom }] : []),
    { label: "Print BMR", onClick: () => { printBmr(wo.id, store.get()); props.onClose(); } },
  ];

  return (
    <Modal wide title={`BMR mixing - ${wo.campaignNo || wo.woNo} batch ${wo.batchSeq} (${f ? f.kodeFG : (wo.fgId || "-")})`}
      onClose={props.onClose} actions={actions}>
      <dl className="kv" style={{ marginBottom: 8 }}>
        <dt>Status</dt><dd>{woPill(wo.status)}</dd>
        <dt>Mixer</dt><dd>{store.mixerById(wo.mixerId)?.name ?? (wo.mixerId || "-")}</dd>
        <dt>Planned</dt><dd>{Engine.fmtNum(wo.plannedKg, 2)} kg</dd>
        <dt>FR-QA-21</dt><dd>{store.clearancePassed(wo.id, "FR-QA-21") ? "Passed" : "Open (gates InProgress)"}</dd>
      </dl>
      {canProduce && (
        <div className="toolbar" style={{ margin: "6px 0", flexWrap: "wrap" }}>
          <TextInput type="number" step="1" min="1" placeholder="#" style={{ width: 64 }}
            value={draft.phaseNo || ""} onChange={(e) => patch({ phaseNo: Number(e.target.value) || 0 })} />
          <TextInput placeholder="Phase name" style={{ width: 170 }}
            value={draft.phaseName} onChange={(e) => patch({ phaseName: e.target.value })} />
          <div style={{ minWidth: 220 }}>
            <ComboBox options={matOpts} value={draft.materialCode} placeholder="Material…"
              onChange={(v) => patch({ materialCode: v })} />
          </div>
          <TextInput type="number" step="0.0001" placeholder="theor. kg" style={{ width: 110 }}
            value={draft.theoreticalKg || ""} onChange={(e) => patch({ theoreticalKg: Number(e.target.value) || 0 })} />
          <TextInput type="number" step="0.0001" placeholder="actual kg" style={{ width: 110 }}
            value={draft.actualKg || ""} onChange={(e) => patch({ actualKg: Number(e.target.value) || 0 })} />
          <TextInput placeholder="vessel" style={{ width: 110 }}
            value={draft.vessel} onChange={(e) => patch({ vessel: e.target.value })} />
          <TextInput type="number" step="0.1" placeholder="Hz" style={{ width: 74 }}
            value={draft.homogenizerHz || ""} onChange={(e) => patch({ homogenizerHz: Number(e.target.value) || 0 })} />
          <TextInput type="number" step="0.1" placeholder="°C" style={{ width: 74 }}
            value={draft.temperatureC || ""} onChange={(e) => patch({ temperatureC: Number(e.target.value) || 0 })} />
          <TextInput placeholder="operator" style={{ width: 120 }}
            value={draft.operator} onChange={(e) => patch({ operator: e.target.value })} />
          <Btn variant="primary" onClick={addPhase}>Add phase</Btn>
        </div>
      )}
      <DataTable cols={phaseCols} rows={phases} getKey={(p) => p.id}
        emptyText="No BMR phase recorded yet. Add a phase or seed from the BOM." />
      <div className="hint" style={{ marginTop: 4, textAlign: "right" }}>
        Total theoretical {Engine.fmtNum(totT, 2)} kg / actual {Engine.fmtNum(totA, 2)} kg (planned {Engine.fmtNum(wo.plannedKg, 2)} kg)
      </div>
    </Modal>
  );
}

/* ---------------- 2. BTIP bulk transfer ---------------- */

function BtipTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canProduce = rbac.canProduce();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const needle = q.trim().toLowerCase();

  const rows = db.btipTransfers.filter((b) => {
    if (status && b.status !== status) return false;
    if (!needle) return true;
    return `${b.transferNo} ${b.fromVessel} ${b.toHopper} ${b.bulkCode} ${b.campaignNo}`.toLowerCase().includes(needle);
  });

  function confirmTransfer(b: BtipTransfer) {
    confirm(`Confirm BTIP transfer ${b.transferNo} (${Engine.fmtNum(b.qty)} ${b.uom || ""} ${b.fromVessel} → ${b.toHopper})?`, () => {
      store.saveBtipTransfer({ ...b, status: "Confirmed" }, false, b.id);
      toast("Transfer confirmed", "ok");
    }, "Confirm transfer");
  }

  const cols: Col<BtipTransfer>[] = [
    { label: "Transfer No", cls: "mono", render: (b) => <b>{b.transferNo}</b> },
    { label: "Campaign", cls: "mono", render: (b) => b.campaignNo || "-" },
    { label: "From vessel", render: (b) => b.fromVessel || "-" },
    { label: "To hopper", render: (b) => b.toHopper || "-" },
    { label: "Bulk code", cls: "mono", render: (b) => b.bulkCode || "-" },
    { label: "Qty", cls: "num", render: (b) => `${Engine.fmtNum(b.qty)} ${b.uom || ""}` },
    { label: "By / QA", render: (b) => <span style={{ fontSize: 11.5 }}>{[b.transferredBy, b.qaBy].filter(Boolean).join(" / ") || "-"}</span> },
    { label: "Status", render: (b) => btipPill(b.status) },
    {
      label: "",
      render: (b) => (
        <div className="btn-row">
          {canProduce && b.status === "Draft" && (
            <Btn variant="primary" onClick={() => confirmTransfer(b)}>Confirm</Btn>
          )}
          <Btn onClick={() => printBtip(b.transferNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search transfer no / vessel / hopper…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Draft", "Draft"], ["Confirmed", "Confirmed"], ["Void", "Void"]]} />
        <div className="spacer" />
        <span className="hint">{db.btipTransfers.length} transfers</span>
        {canProduce && <Btn variant="primary" onClick={() => setCreating(true)}>New transfer</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(b) => b.id} emptyText="No BTIP transfer yet." />
      {creating && <BtipModal onClose={() => setCreating(false)} />}
    </>
  );
}

function BtipModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [woId, setWoId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [bulk, setBulk] = useState("");
  const [qty, setQty] = useState("");
  const [uom, setUom] = useState("Kg");
  const [qa, setQa] = useState("");
  const [note, setNote] = useState("");

  const wos = db.workOrdersBulk.filter((w) => w.status === "InProgress" || w.status === "Released" || w.status === "Done");
  const woOpts: [string, string][] = ([["", "(no work order)"]] as [string, string][])
    .concat(wos.map((w) => {
      const f = store.fgById(w.fgId);
      return [w.id, `${w.campaignNo || w.woNo} · batch ${w.batchSeq} · ${f ? f.kodeFG : (w.fgId || "-")} · ${Engine.fmtNum(w.plannedKg, 0)} kg`];
    }));

  function create() {
    const n = Number(qty) || 0;
    if (n <= 0) return toast("Quantity must be positive", "err");
    const w = woId ? db.workOrdersBulk.find((x) => x.id === woId) : null;
    const res = store.createBtipTransfer({
      woId: woId || "", campaignNo: w ? w.campaignNo : "", fromVessel: from.trim(), toHopper: to.trim(),
      bulkCode: bulk.trim() || (w ? w.bulkCode : ""), qty: n, uom: uom.trim() || "Kg", qaBy: qa.trim(), note: note.trim(),
    });
    toast(`BTIP ${res.transferNo} created (Draft)`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New BTIP transfer" onClose={props.onClose}
      actions={[{ label: "Create transfer (Draft)", cls: "primary", onClick: create }]}>
      <Field label="Work order">
        <ComboBox options={woOpts} value={woId} placeholder="Type to search work order…" onChange={setWoId} />
      </Field>
      <div className="form-grid">
        <Field label="From vessel"><TextInput placeholder="Source vessel (e.g. Himix)" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To hopper"><TextInput placeholder="Destination hopper / tank" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Bulk code"><TextInput placeholder="Bulk code" value={bulk} onChange={(e) => setBulk(e.target.value)} /></Field>
        <Field label="Qty"><TextInput type="number" step="0.0001" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="UoM"><TextInput value={uom} onChange={(e) => setUom(e.target.value)} /></Field>
        <Field label="QA verified by"><TextInput placeholder="QA verified by" value={qa} onChange={(e) => setQa(e.target.value)} /></Field>
      </div>
      <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

/* ---------------- 3. pack work orders ---------------- */

function PackTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const canProduce = rbac.canProduce();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [yielding, setYielding] = useState<WorkOrderPack | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.workOrdersPack.filter((w) => {
    if (status && w.status !== status) return false;
    if (!needle) return true;
    const f = store.fgById(w.fgId);
    return `${w.woNo} ${w.campaignNo} ${f ? f.kodeFG : w.fgId} ${w.bulkCode}`.toLowerCase().includes(needle);
  });

  function transition(w: WorkOrderPack, to: string) {
    if (to === "InProgress" && !store.clearancePassed(w.id, "FR-QA-22")) {
      toast("FR-QA-22 packing line clearance must be Passed first (QA / QC page)", "err");
      return;
    }
    if (store.transitionPackWo(w.id, to)) toast(`Pack WO ${to}`, "ok");
    else toast("Blocked - check rendemen 95-100% / variance remark / role", "err");
  }

  const cols: Col<WorkOrderPack>[] = [
    { label: "Pack WO", cls: "mono", render: (w) => <b>{w.woNo}</b> },
    { label: "Campaign", cls: "mono", render: (w) => w.campaignNo || "-" },
    { label: "Finish Good", cls: "mono", render: (w) => { const f = store.fgById(w.fgId); return f ? f.kodeFG : (w.fgId || "-"); } },
    { label: "Theoretical", cls: "num", render: (w) => `${Engine.fmtNum(w.theoreticalOutput, 0)} ${w.outputUnit || ""}` },
    { label: "Rejects", cls: "num", render: (w) => Engine.fmtNum(w.rejects, 0) },
    { label: "Actual yield", cls: "num", render: (w) => Engine.fmtNum(w.actualYield, 0) },
    { label: "Rendemen", cls: "num", render: (w) => rendemenCell(Number(w.rendemenPct) || 0) },
    {
      label: "FR-QA-22",
      render: (w) => store.clearancePassed(w.id, "FR-QA-22")
        ? <span className="pill aktif">Passed</span>
        : <span className="pill pending">Open</span>,
    },
    { label: "Status", render: (w) => woPill(w.status) },
    {
      label: "",
      render: (w) => (
        <div className="btn-row">
          {canProduce && (w.status === "Released" || w.status === "InProgress") && (
            <Btn variant="primary" onClick={() => setYielding(w)}>Record yield</Btn>
          )}
          {rbac.transitionsFrom("workOrderPack", w.status).map((t) => (
            <Btn key={t.to} variant={t.to === "Void" ? "danger" : ""} onClick={() => transition(w, t.to)}>{t.to}</Btn>
          ))}
          <Btn onClick={() => printPackWo(w.woNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search pack WO / campaign / FG…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Planned", "Planned"], ["Released", "Released"], ["InProgress", "InProgress"], ["Done", "Done"], ["Void", "Void"]]} />
        <div className="spacer" />
        <span className="hint">{db.workOrdersPack.length} work orders</span>
        {(canProduce || rbac.canPlan()) && <Btn variant="primary" onClick={() => setCreating(true)}>New pack WO</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(w) => w.id}
        emptyText="No pack work order yet. Create one from a Done bulk batch." />
      {creating && <PackModal onClose={() => setCreating(false)} />}
      {yielding && <YieldModal wo={yielding} onClose={() => setYielding(null)} />}
    </>
  );
}

function PackModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [bulkId, setBulkId] = useState("");
  const [theo, setTheo] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [note, setNote] = useState("");

  const done = db.workOrdersBulk.filter((w) => w.status === "Done");
  const bulkOpts: [string, string][] = ([["", "(select a finished bulk batch)"]] as [string, string][])
    .concat(done.map((w) => {
      const f = store.fgById(w.fgId);
      return [w.id, `${w.campaignNo || w.woNo} · batch ${w.batchSeq} · ${f ? f.kodeFG : (w.fgId || "-")} · ${Engine.fmtNum(w.plannedKg, 2)} kg`];
    }));

  function create() {
    if (!bulkId) return toast("Select a finished bulk batch", "err");
    const b = db.workOrdersBulk.find((x) => x.id === bulkId)!;
    const res = store.createPackWo({
      campaignNo: b.campaignNo, soId: b.soId, fgId: b.fgId, bulkWoId: b.id, bulkCode: b.bulkCode,
      theoreticalOutput: Number(theo) || 0, outputUnit: unit, note: note.trim(),
    });
    toast(`Pack WO ${res.woNo} created (Planned)`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New pack work order (FR-QA-13)" onClose={props.onClose}
      actions={[{ label: "Create pack WO", cls: "primary", onClick: create }]}>
      <Field label="Finished bulk batch"
        hint={done.length ? "Packing draws on a bulk batch that reached Done." : "No bulk batch is Done yet - finish mixing first."}>
        <ComboBox options={bulkOpts} value={bulkId} placeholder="Type to search bulk batch…" onChange={setBulkId} />
      </Field>
      <div className="form-grid">
        <Field label="Theoretical output" hint="Expected saleable output; rendemen = actual / theoretical.">
          <TextInput type="number" step="1" min="0" value={theo} onChange={(e) => setTheo(e.target.value)} />
        </Field>
        <Field label="Output unit">
          <Select value={unit} onChange={setUnit}
            options={[["pcs", "pcs"], ["Kg", "Kg"], ["unit", "unit"], ["box", "box"]]} />
        </Field>
      </div>
      <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function YieldModal(props: { wo: WorkOrderPack; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const wo = db.workOrdersPack.find((w) => w.id === props.wo.id) ?? props.wo;
  const f = store.fgById(wo.fgId);
  const [rejects, setRejects] = useState(String(wo.rejects || 0));
  const [actualYield, setActualYield] = useState(String(wo.actualYield || 0));
  const [labor, setLabor] = useState(String(wo.laborHours || 0));
  const [machine, setMachine] = useState(String(wo.machineHours || 0));
  const [remark, setRemark] = useState(wo.varianceRemark || "");

  const rendemen = store.rendemenOf(wo.theoreticalOutput, Number(actualYield) || 0);
  const bad = rendemen < 95 || rendemen > 100;

  function save() {
    store.saveWorkOrderPack({
      ...wo,
      rejects: Number(rejects) || 0,
      actualYield: Number(actualYield) || 0,
      laborHours: Number(labor) || 0,
      machineHours: Number(machine) || 0,
      varianceRemark: remark.trim(),
    }, false, wo.id);
    toast(`Yield saved - rendemen ${Engine.fmtNum(store.packWoById(wo.id)?.rendemenPct ?? rendemen, 2)} %`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title={`Record yield - ${wo.woNo}`} onClose={props.onClose}
      actions={[{ label: "Save yield", cls: "primary", onClick: save }]}>
      <div className="hint" style={{ marginBottom: 8, color: "var(--muted)" }}>
        {f ? f.kodeFG : (wo.fgId || "-")} - theoretical output {Engine.fmtNum(wo.theoreticalOutput, 0)} {wo.outputUnit || ""}.
      </div>
      <div className="form-grid">
        <Field label="Rejects"><TextInput type="number" step="1" min="0" value={rejects} onChange={(e) => setRejects(e.target.value)} /></Field>
        <Field label="Actual yield"><TextInput type="number" step="1" min="0" value={actualYield} onChange={(e) => setActualYield(e.target.value)} /></Field>
        <Field label="Labor hours"><TextInput type="number" step="0.1" min="0" value={labor} onChange={(e) => setLabor(e.target.value)} /></Field>
        <Field label="Machine hours"><TextInput type="number" step="0.1" min="0" value={machine} onChange={(e) => setMachine(e.target.value)} /></Field>
      </div>
      <Field label="Variance remark">
        <TextArea rows={2} style={{ width: "100%" }} placeholder="Variance remark (mandatory if rendemen is outside 95-100%)"
          value={remark} onChange={(e) => setRemark(e.target.value)} />
      </Field>
      <div className="hint" style={{ marginTop: 6 }}>
        Rendemen = {Engine.fmtNum(rendemen, 2)} % {bad
          ? <span style={{ color: "var(--red)" }}>(outside 95-100% - a variance remark is required to close)</span>
          : <span style={{ color: "var(--green)" }}>(within 95-100%)</span>}
      </div>
    </Modal>
  );
}
