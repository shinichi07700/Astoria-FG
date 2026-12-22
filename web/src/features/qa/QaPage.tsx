import { useState } from "react";
import { Engine } from "../../lib/engine";
import type {
  ClearanceCheck, ClearanceType, IpcCheck, IpcRecord, IpcType,
  LineClearance, Release, WorkOrderBulk, WorkOrderPack,
} from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, Chip, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag,
  TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printClearance, printIpc, printRelease } from "./print";

const SUB = "Line clearances (FR-QA-21/22/23) gate each production step, in-process controls (FR-QA-25 weight uniformity, FR-QC-05 seal integrity) are validated against the formula/packaging master limits, and the final release (FR-QC-06) dispositions the finished batch.";

const CHECKLISTS: Record<ClearanceType, string[]> = {
  "FR-QA-21": ["Line cleared from previous product", "No leftover bulk / labels / documents",
    "Equipment clean & calibrated", "Raw materials verified vs BOM & released lots",
    "Weighing balance verified", "Environmental (RH / temp) within limit"],
  "FR-QA-22": ["Packing line cleared", "Correct packaging components staged",
    "Inkjet / label artwork verified vs Packaging Code", "Carton & master shipper correct",
    "Sealer / shrink-tunnel settings verified", "Bulk release & BTIP transfer confirmed"],
  "FR-QA-23": ["Batch code correct vs work order", "Expiry date (ED) correct",
    "Inkjet legible & correctly positioned", "Coding syntax matches Packaging Code master",
    "Batch / ED verified against SO & label spec"],
};
const IPC_PARAMS: [string, string][] = [
  ["fill", "Fill / weight uniformity"], ["ph", "pH"], ["seal", "Seal integrity (leaks)"],
  ["homogenizer_hz", "Homogenizer (Hz)"], ["temperature_c", "Temperature (°C)"], ["other", "Other"],
];

type AnyWo = WorkOrderBulk | WorkOrderPack;
type Tab = "lc" | "ipc" | "rel";

function lcPill(status: string) {
  const cls = status === "Passed" ? "aktif" : status === "Failed" ? "nonaktif" : "pending";
  return <span className={"pill " + cls}>{status || "Open"}</span>;
}
function resPill(status: string) {
  return <span className={"pill " + (status === "Fail" ? "nonaktif" : "aktif")}>{status || "Pass"}</span>;
}
function dispPill(status: string) {
  const cls = status === "Approved" ? "aktif" : status === "Rejected" ? "nonaktif" : status === "Hold" ? "info" : "pending";
  return <span className={"pill " + cls}>{status || "Pending"}</span>;
}
function localPass(c: IpcCheck): boolean {
  const v = Number(c.value);
  if (Number.isNaN(v)) return c.pass !== false;
  if (c.min !== "" && c.min != null && v < Number(c.min)) return false;
  if (c.max !== "" && c.max != null && v > Number(c.max)) return false;
  return true;
}
function findWo(db: ReturnType<typeof useDb>, id: string): { wo: AnyWo; type: "Bulk" | "Pack" } | null {
  if (!id) return null;
  const b = db.workOrdersBulk.find((w) => String(w.id) === String(id));
  if (b) return { wo: b, type: "Bulk" };
  const p = db.workOrdersPack.find((w) => String(w.id) === String(id));
  if (p) return { wo: p, type: "Pack" };
  return null;
}
function woRefOf(f: { wo: AnyWo; type: "Bulk" | "Pack" } | null): string {
  if (!f) return "";
  return f.type === "Bulk" ? (f.wo.campaignNo || f.wo.woNo) : f.wo.woNo;
}
function woOptions(db: ReturnType<typeof useDb>, store: ReturnType<typeof useStore>): [string, string][] {
  const opts: [string, string][] = [["", "(select a work order)"]];
  db.workOrdersBulk.forEach((w) => {
    const f = store.fgById(w.fgId);
    opts.push([w.id, `BULK ${w.campaignNo || w.woNo} · batch ${w.batchSeq} · ${f ? f.kodeFG : (w.fgId || "-")} [${w.status}]`]);
  });
  db.workOrdersPack.forEach((w) => {
    const f = store.fgById(w.fgId);
    opts.push([w.id, `PACK ${w.woNo || w.campaignNo} · ${f ? f.kodeFG : (w.fgId || "-")} [${w.status}]`]);
  });
  return opts;
}

export function QaPage() {
  const [tab, setTab] = useState<Tab>("lc");
  const db = useDb();
  const rbac = useRbac();
  return (
    <>
      <PageHead title="QA / QC" sub={SUB} />
      <Card
        title={tab === "lc" ? "Line clearances (FR-QA-21 / 22 / 23)"
          : tab === "ipc" ? "In-process control (FR-QA-25 / FR-QC-05)"
          : "Release / disposition (FR-QC-06)"}
        tight
        actions={
          <>
            <Chip active={tab === "lc"} onClick={() => setTab("lc")}>Line clearances</Chip>
            <Chip active={tab === "ipc"} onClick={() => setTab("ipc")}>In-process control</Chip>
            <Chip active={tab === "rel"} onClick={() => setTab("rel")}>Release</Chip>
          </>
        }>
        {tab === "lc" ? <ClearanceTab /> : tab === "ipc" ? <IpcTab /> : <ReleaseTab />}
      </Card>
      {!rbac.canInspect() && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - QA/QC signs clearances, IPC and releases.
        </div>
      )}
    </>
  );
}

/* ---------------- 1. line clearances ---------------- */

function ClearanceTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canQA = rbac.canInspect();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<LineClearance | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.lineClearances.filter((c) => {
    if (type && c.clearanceType !== type) return false;
    if (status && c.status !== status) return false;
    if (!needle) return true;
    return `${c.clearanceNo} ${c.woRef} ${c.campaignNo} ${c.clearanceType}`.toLowerCase().includes(needle);
  });

  function decide(c: LineClearance, to: "Passed" | "Failed") {
    confirm(`${to === "Passed" ? "Pass" : "Fail"} line clearance ${c.clearanceNo} (${c.clearanceType}) for ${c.woRef || c.woId}?` +
      (to === "Passed" ? " The gated work order may then start." : " The work order stays blocked."), () => {
      if (store.setClearanceStatus(c.id, to)) toast(`Clearance ${to.toLowerCase()}`, "ok");
      else toast("QA disposition not allowed for your role", "err");
    }, `${to === "Passed" ? "Pass" : "Fail"} clearance`);
  }

  const cols: Col<LineClearance>[] = [
    { label: "Clearance No", cls: "mono", render: (c) => <b>{c.clearanceNo}</b> },
    { label: "Type", render: (c) => <Tag>{c.clearanceType}</Tag> },
    { label: "Work order", cls: "mono", render: (c) => c.woRef || c.woId || "-" },
    { label: "Campaign", cls: "mono", render: (c) => c.campaignNo || "-" },
    { label: "Checks", cls: "num", render: (c) => `${c.checklist.filter((x) => x.ok).length} / ${c.checklist.length}` },
    { label: "QC signer", render: (c) => c.qcSigner || "-" },
    { label: "Status", render: (c) => lcPill(c.status) },
    {
      label: "",
      render: (c) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(c)}>View</Btn>
          {canQA && c.status === "Open" && rbac.transitionsFrom("lineClearance", "Open").map((t) => (
            <Btn key={t.to} variant={t.to === "Passed" ? "primary" : "danger"}
              onClick={() => decide(c, t.to as "Passed" | "Failed")}>
              {t.to === "Passed" ? "Pass" : "Fail"}
            </Btn>
          ))}
          <Btn onClick={() => printClearance(c.clearanceNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search clearance no / work order / campaign…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={type} onChange={setType}
          options={[["", "All types"], ["FR-QA-21", "FR-QA-21 mixing/filling"], ["FR-QA-22", "FR-QA-22 packing"], ["FR-QA-23", "FR-QA-23 inkjet"]]} />
        <Select value={status} onChange={setStatus}
          options={[["", "All statuses"], ["Open", "Open"], ["Passed", "Passed"], ["Failed", "Failed"]]} />
        <div className="spacer" />
        <span className="hint">{db.lineClearances.length} records</span>
        {canQA && <Btn variant="primary" onClick={() => setCreating(true)}>New clearance</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(c) => c.id}
        emptyText="No line clearance yet. Raise one against a released work order." />
      {creating && <ClearanceModal onClose={() => setCreating(false)} />}
      {viewing && <ClearanceView clearance={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function ClearanceModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [woId, setWoId] = useState("");
  const [type, setType] = useState<ClearanceType>("FR-QA-21");
  const [items, setItems] = useState<ClearanceCheck[]>(() =>
    CHECKLISTS["FR-QA-21"].map((t) => ({ item: t, ok: false, note: "" })));
  const [note, setNote] = useState("");

  function changeType(t: ClearanceType) {
    setType(t);
    setItems(CHECKLISTS[t].map((x) => ({ item: x, ok: false, note: "" })));
  }
  function patchCheck(i: number, p: Partial<ClearanceCheck>) {
    setItems((list) => list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  }
  function create() {
    if (!woId) return toast("Select a work order", "err");
    const f = findWo(db, woId);
    const res = store.createLineClearance({
      clearanceType: type, woType: f ? f.type : "Bulk", woId,
      woRef: woRefOf(f), campaignNo: f && f.wo.campaignNo ? f.wo.campaignNo : "",
      checklist: items, note: note.trim(),
    });
    toast(`Line clearance ${res.clearanceNo} created (Open)`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New line clearance" onClose={props.onClose}
      actions={[{ label: "Create clearance", cls: "primary", onClick: create }]}>
      <div className="form-grid">
        <Field label="Work order" hint="Bulk WOs are gated by FR-QA-21; pack WOs by FR-QA-22.">
          <ComboBox options={woOptions(db, store)} value={woId} placeholder="Type to search work order…" onChange={setWoId} />
        </Field>
        <Field label="Clearance type">
          <Select value={type} onChange={(v) => changeType(v as ClearanceType)}
            options={[["FR-QA-21", "FR-QA-21 (mixing & filling)"], ["FR-QA-22", "FR-QA-22 (packing)"], ["FR-QA-23", "FR-QA-23 (inkjet batch/ED)"]]} />
        </Field>
      </div>
      <div style={{ fontWeight: 700, fontSize: 12.5, margin: "8px 0 4px" }}>Checklist</div>
      {items.map((it, i) => (
        <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", margin: "3px 0" }}>
          <input type="checkbox" checked={it.ok} onChange={(e) => patchCheck(i, { ok: e.target.checked })} />
          <span style={{ flex: 1, fontSize: 12.5 }}>{it.item}</span>
          <TextInput placeholder="remark" style={{ width: 180 }} value={it.note}
            onChange={(e) => patchCheck(i, { note: e.target.value })} />
        </div>
      ))}
      <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function ClearanceView(props: { clearance: LineClearance; onClose(): void }) {
  const store = useStore();
  const c = props.clearance;
  const cols: Col<ClearanceCheck>[] = [
    { label: "#", cls: "num", render: (x) => String(c.checklist.indexOf(x) + 1) },
    { label: "Checklist item", render: (x) => x.item },
    { label: "OK", render: (x) => x.ok ? <span style={{ color: "var(--green)" }}>✓</span> : <span style={{ color: "var(--muted)" }}>—</span> },
    { label: "Remark", render: (x) => x.note || "" },
  ];
  return (
    <Modal wide title={`Line clearance ${c.clearanceNo}`} onClose={props.onClose}
      actions={[{ label: "Print", onClick: () => { printClearance(c.clearanceNo, store.get()); props.onClose(); } }]}>
      <dl className="kv" style={{ marginBottom: 10 }}>
        <dt>Type</dt><dd><Tag>{c.clearanceType}</Tag></dd>
        <dt>Work order</dt><dd className="mono">{c.woRef || c.woId || "-"} ({c.woType})</dd>
        <dt>Campaign</dt><dd className="mono">{c.campaignNo || "-"}</dd>
        <dt>Status</dt><dd>{lcPill(c.status)}</dd>
        <dt>QC signer</dt><dd>{c.qcSigner || "-"}</dd>
        <dt>QC time</dt><dd className="mono">{c.qcTime || "-"}</dd>
        <dt>Note</dt><dd>{c.note || "-"}</dd>
      </dl>
      <DataTable cols={cols} rows={c.checklist} emptyText="No checklist." />
    </Modal>
  );
}

/* ---------------- 2. in-process control ---------------- */

function IpcTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const canQA = rbac.canInspect();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<IpcRecord | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.ipcRecords.filter((r) => {
    if (type && r.ipcType !== type) return false;
    if (!needle) return true;
    return `${r.ipcNo} ${r.woRef} ${r.campaignNo} ${r.ipcType}`.toLowerCase().includes(needle);
  });

  const cols: Col<IpcRecord>[] = [
    { label: "IPC No", cls: "mono", render: (r) => <b>{r.ipcNo}</b> },
    { label: "Type", render: (r) => <Tag>{r.ipcType}</Tag> },
    { label: "Work order", cls: "mono", render: (r) => r.woRef || r.woId || "-" },
    { label: "Checkpoints", cls: "num", render: (r) => String(r.checks.length) },
    { label: "Inspector", render: (r) => r.inspector || "-" },
    { label: "Recorded", cls: "mono", render: (r) => r.recordedAt || "-" },
    { label: "Result", render: (r) => resPill(r.result) },
    {
      label: "",
      render: (r) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(r)}>View</Btn>
          <Btn onClick={() => printIpc(r.ipcNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search IPC no / work order / campaign…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={type} onChange={setType}
          options={[["", "All types"], ["FR-QA-25", "FR-QA-25 weight uniformity"], ["FR-QC-05", "FR-QC-05 seal integrity"], ["PROCESS", "Process profile"]]} />
        <div className="spacer" />
        <span className="hint">{db.ipcRecords.length} records</span>
        {canQA && <Btn variant="primary" onClick={() => setCreating(true)}>New IPC record</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(r) => r.id} emptyText="No IPC record yet." />
      {creating && <IpcModal onClose={() => setCreating(false)} />}
      {viewing && <IpcView record={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function IpcModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [woId, setWoId] = useState("");
  const [ipcType, setIpcType] = useState<IpcType>("FR-QA-25");
  const [note, setNote] = useState("");
  const [param, setParam] = useState("fill");
  const [value, setValue] = useState("");
  const [checks, setChecks] = useState<IpcCheck[]>([]);

  const fgId = (() => {
    const f = findWo(db, woId);
    return f && f.wo.fgId ? f.wo.fgId : "";
  })();

  function addCheckpoint() {
    if (value === "") return toast("Enter a measured value", "err");
    const lim = store.ipcLimit(fgId, param);
    setChecks((list) => list.concat({
      param, value: Number(value), unit: lim ? lim.unit : (param === "seal" ? "pcs" : ""),
      min: lim && lim.min != null ? lim.min : "", max: lim && lim.max != null ? lim.max : "",
    }));
    setValue("");
  }
  function save() {
    if (!woId) return toast("Select a work order", "err");
    if (!checks.length) return toast("Add at least one checkpoint", "err");
    const f = findWo(db, woId);
    const res = store.createIpcRecord({
      ipcType, woId, woRef: woRefOf(f), campaignNo: f && f.wo.campaignNo ? f.wo.campaignNo : "",
      fgId, checks, note: note.trim(),
    });
    toast(`IPC ${res.ipcNo} saved - ${res.result}`, res.result === "Pass" ? "ok" : "err");
    props.onClose();
  }

  const cols: Col<IpcCheck>[] = [
    { label: "Parameter", cls: "mono", render: (c) => c.param },
    { label: "Value", cls: "num", render: (c) => Engine.fmtNum(c.value) },
    { label: "Unit", render: (c) => c.unit || "" },
    { label: "Min", cls: "num", render: (c) => c.min === "" ? "-" : Engine.fmtNum(c.min) },
    { label: "Max", cls: "num", render: (c) => c.max === "" ? "-" : Engine.fmtNum(c.max) },
    { label: "Result", render: (c) => resPill(localPass(c) ? "Pass" : "Fail") },
    {
      label: "",
      render: (c) => (
        <Btn variant="danger" onClick={() => setChecks((list) => list.filter((x) => x !== c))}>Remove</Btn>
      ),
    },
  ];

  return (
    <Modal wide title="New IPC record" onClose={props.onClose}
      actions={[{ label: "Save IPC record", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        <Field label="Work order">
          <ComboBox options={woOptions(db, store)} value={woId} placeholder="Type to search work order…" onChange={setWoId} />
        </Field>
        <Field label="IPC type">
          <Select value={ipcType} onChange={(v) => setIpcType(v as IpcType)}
            options={[["FR-QA-25", "FR-QA-25 (weight uniformity)"], ["FR-QC-05", "FR-QC-05 (seal integrity)"], ["PROCESS", "Process profile (Hz / temp)"]]} />
        </Field>
      </div>
      <div className="toolbar" style={{ margin: "6px 0" }}>
        <Select value={param} onChange={setParam} options={IPC_PARAMS} />
        <TextInput type="number" step="0.01" placeholder="value" style={{ width: 120 }}
          value={value} onChange={(e) => setValue(e.target.value)} />
        <Btn onClick={addCheckpoint}>Add checkpoint</Btn>
      </div>
      <DataTable cols={cols} rows={checks} getKey={(c) => c.param + String(c.value) + String(checks.indexOf(c))}
        emptyText="No checkpoint added yet. Limits for fill / pH load from the packaging / formula master." />
      <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function IpcView(props: { record: IpcRecord; onClose(): void }) {
  const store = useStore();
  const r = props.record;
  const cols: Col<IpcCheck>[] = [
    { label: "Parameter", cls: "mono", render: (c) => c.param },
    { label: "Value", cls: "num", render: (c) => Engine.fmtNum(c.value) },
    { label: "Unit", render: (c) => c.unit || "" },
    { label: "Min", cls: "num", render: (c) => c.min === "" ? "-" : Engine.fmtNum(c.min) },
    { label: "Max", cls: "num", render: (c) => c.max === "" ? "-" : Engine.fmtNum(c.max) },
    { label: "Result", render: (c) => resPill(c.pass === false ? "Fail" : "Pass") },
  ];
  return (
    <Modal wide title={`IPC ${r.ipcNo}`} onClose={props.onClose}
      actions={[{ label: "Print", onClick: () => { printIpc(r.ipcNo, store.get()); props.onClose(); } }]}>
      <dl className="kv" style={{ marginBottom: 10 }}>
        <dt>Type</dt><dd><Tag>{r.ipcType}</Tag></dd>
        <dt>Work order</dt><dd className="mono">{r.woRef || r.woId || "-"}</dd>
        <dt>Campaign</dt><dd className="mono">{r.campaignNo || "-"}</dd>
        <dt>Result</dt><dd>{resPill(r.result)}</dd>
        <dt>Inspector</dt><dd>{r.inspector || "-"}</dd>
        <dt>Recorded</dt><dd className="mono">{r.recordedAt || "-"}</dd>
        <dt>Note</dt><dd>{r.note || "-"}</dd>
      </dl>
      <DataTable cols={cols} rows={r.checks} emptyText="No checkpoint." />
    </Modal>
  );
}

/* ---------------- 3. release / disposition ---------------- */

function ReleaseTab() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canQA = rbac.canRelease();
  const [q, setQ] = useState("");
  const [disposition, setDisposition] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Release | null>(null);
  const needle = q.trim().toLowerCase();

  const rows = db.releases.filter((r) => {
    if (disposition && r.disposition !== disposition) return false;
    if (!needle) return true;
    return `${r.releaseNo} ${r.batchLot} ${r.campaignNo}`.toLowerCase().includes(needle);
  });

  function dispose(r: Release, to: string) {
    confirm(`Set release ${r.releaseNo} (batch ${r.batchLot || "-"}) to ${to}?` +
      (to === "Approved" ? " Approved batches may proceed to FG receipt." : ""), () => {
      if (store.setReleaseDisposition(r.id, to)) toast(`Release ${to}`, "ok");
      else toast("Disposition not allowed for your role", "err");
    }, `${to} release`);
  }

  const cols: Col<Release>[] = [
    { label: "Release No", cls: "mono", render: (r) => <b>{r.releaseNo}</b> },
    { label: "Finish Good", cls: "mono", render: (r) => { const f = store.fgById(r.fgId); return f ? f.kodeFG : (r.fgId || "-"); } },
    { label: "Batch / lot", cls: "mono", render: (r) => r.batchLot || "-" },
    { label: "Campaign", cls: "mono", render: (r) => r.campaignNo || "-" },
    { label: "Signer", render: (r) => r.signer || "-" },
    { label: "Disposition", render: (r) => dispPill(r.disposition) },
    {
      label: "",
      render: (r) => (
        <div className="btn-row">
          <Btn onClick={() => setViewing(r)}>View</Btn>
          {canQA && rbac.transitionsFrom("release", r.disposition).map((t) => (
            <Btn key={t.to} variant={t.to === "Approved" ? "primary" : t.to === "Rejected" ? "danger" : ""}
              onClick={() => dispose(r, t.to)}>{t.to}</Btn>
          ))}
          <Btn onClick={() => printRelease(r.releaseNo, store.get())}>Print</Btn>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="toolbar" style={{ margin: "0 10px 8px" }}>
        <TextInput placeholder="Search release no / batch / campaign…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={disposition} onChange={setDisposition}
          options={[["", "All dispositions"], ["Pending", "Pending"], ["Approved", "Approved"], ["Rejected", "Rejected"], ["Hold", "Hold"]]} />
        <div className="spacer" />
        <span className="hint">{db.releases.length} records</span>
        {canQA && <Btn variant="primary" onClick={() => setCreating(true)}>New release</Btn>}
      </div>
      <DataTable cols={cols} rows={rows} getKey={(r) => r.id}
        emptyText="No release yet. Raise one from a finished (Done) pack work order." />
      {creating && <ReleaseModal onClose={() => setCreating(false)} />}
      {viewing && <ReleaseView release={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function ReleaseModal(props: { onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [packId, setPackId] = useState("");
  const [batch, setBatch] = useState("");
  const [qa, setQa] = useState("");
  const [qc, setQc] = useState("");
  const [note, setNote] = useState("");

  const done = db.workOrdersPack.filter((w) => w.status === "Done");
  const packOpts: [string, string][] = ([["", "(select a finished pack WO)"]] as [string, string][])
    .concat(done.map((w) => {
      const f = store.fgById(w.fgId);
      return [w.id, `${w.woNo || w.campaignNo} · ${f ? f.kodeFG : "-"} · yield ${Engine.fmtNum(w.actualYield, 0)} ${w.outputUnit} · rendemen ${Engine.fmtNum(w.rendemenPct, 2)}%`];
    }));

  function create() {
    if (!packId) return toast("Select a finished pack work order", "err");
    const w = store.packWoById(packId);
    if (!w) return toast("Pack work order not found", "err");
    const res = store.createRelease({
      woPackId: w.id, fgId: w.fgId, campaignNo: w.campaignNo, batchLot: batch.trim(),
      qaCopy: qa.trim(), qcCopy: qc.trim(), note: note.trim(),
    });
    toast(`Release ${res.releaseNo} created (Pending)`, "ok");
    props.onClose();
  }

  return (
    <Modal wide title="New release (FR-QC-06)" onClose={props.onClose}
      actions={[{ label: "Create release (Pending)", cls: "primary", onClick: create }]}>
      <Field label="Finished pack work order"
        hint={done.length ? "" : "No pack work order is Done yet - finish packing first."}>
        <ComboBox options={packOpts} value={packId} placeholder="Type to search pack work order…" onChange={setPackId} />
      </Field>
      <div className="form-grid">
        <Field label="FG batch / lot"><TextInput placeholder="FG batch / lot no" value={batch} onChange={(e) => setBatch(e.target.value)} /></Field>
        <Field label="QA copy ref"><TextInput placeholder="QA archive copy ref" value={qa} onChange={(e) => setQa(e.target.value)} /></Field>
        <Field label="QC copy ref"><TextInput placeholder="QC archive copy ref" value={qc} onChange={(e) => setQc(e.target.value)} /></Field>
      </div>
      <Field label="Note"><TextInput placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function ReleaseView(props: { release: Release; onClose(): void }) {
  const store = useStore();
  const db = useDb();
  const r = props.release;
  const w = r.woPackId ? db.workOrdersPack.find((x) => String(x.id) === String(r.woPackId)) : null;
  const f = store.fgById(r.fgId);
  return (
    <Modal wide title={`Release ${r.releaseNo}`} onClose={props.onClose}
      actions={[{ label: "Print", onClick: () => { printRelease(r.releaseNo, store.get()); props.onClose(); } }]}>
      <dl className="kv">
        <dt>Disposition</dt><dd>{dispPill(r.disposition)}</dd>
        <dt>Finish Good</dt><dd className="mono">{f ? f.kodeFG : (r.fgId || "-")}</dd>
        <dt>Batch / lot</dt><dd className="mono">{r.batchLot || "-"}</dd>
        <dt>Campaign</dt><dd className="mono">{r.campaignNo || "-"}</dd>
        <dt>Pack WO</dt><dd className="mono">{w ? w.woNo : (r.woPackId || "-")}</dd>
        <dt>Rendemen</dt><dd>{w ? `${Engine.fmtNum(w.rendemenPct, 2)} %` : "-"}</dd>
        <dt>Signer</dt><dd>{r.signer || "-"}</dd>
        <dt>Released at</dt><dd className="mono">{r.releasedAt || "-"}</dd>
        <dt>QA copy</dt><dd>{r.qaCopy || "-"}</dd>
        <dt>QC copy</dt><dd>{r.qcCopy || "-"}</dd>
        <dt>Note</dt><dd>{r.note || "-"}</dd>
      </dl>
    </Modal>
  );
}
