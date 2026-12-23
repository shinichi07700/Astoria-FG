import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Engine, type ExplodedLine } from "../../lib/engine";
import type { Bom, Fg, RequestDoc, SimRecord } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import { Btn, Card, DataTable, Field, PageHead, Select, Tag, TextInput, useConfirm, useToast, type Col } from "../../ui/primitives";
import { printSimulation } from "./print";

interface SimResult {
  fg: Fg;
  bom: Bom;
  orderQty: number;
  date: string;
  explosion: { lines: ExplodedLine[]; mrLines: ExplodedLine[]; prLines: ExplodedLine[] };
}

export function SimulationPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const canWrite = rbac.canWrite("sim");
  const toast = useToast();
  const navigate = useNavigate();
  const withBom = db.fgs.filter((f) => store.bomByFg(f.id));
  const [fgId, setFgId] = useState(() => withBom[0]?.id ?? "");
  const [qty, setQty] = useState(1000);
  const [date, setDate] = useState(() => Engine.todayISO());
  const [result, setResult] = useState<SimResult | null>(null);

  function run() {
    const fg = db.fgs.find((f) => f.id === fgId);
    if (!fg) return toast("Select a Finish Good", "err");
    if (qty <= 0) return toast("Order quantity must be positive", "err");
    const bom = store.bomByFg(fg.id);
    if (!bom) return toast("No BOM for this F/G", "err");
    if (fg.status !== "Aktif") toast(`Warning: F/G status is ${fg.status}`, "err");
    setResult({ fg, bom, orderQty: qty, date, explosion: Engine.explode(bom, qty, store.matMap()) });
  }

  function generateDocs(r: SimResult) {
    const e = r.explosion;
    let mrDoc: RequestDoc | null = null;
    let prDoc: RequestDoc | null = null;
    if (e.mrLines.length) {
      mrDoc = {
        id: store.uid("MR"), type: "MR",
        noDoc: Engine.noRequest("MR", store.nextSeq("mr"), r.date), date: r.date,
        fgId: r.fg.id, fgKode: r.fg.kodeFG, fgName: r.fg.deskripsi,
        noBom: r.bom.noBom, orderQty: r.orderQty,
        lines: e.mrLines.map((l) => ({
          code: l.materialCode, name: l.name, unit: l.unit, qty: l.mrQty, onHand: l.onHand,
          remark: `Issue from warehouse (${l.supportedBy || "-"})`,
        })),
      };
      store.saveRequest(mrDoc);
    }
    if (e.prLines.length) {
      prDoc = {
        id: store.uid("PR"), type: "PR",
        noDoc: Engine.noRequest("PR", store.nextSeq("pr"), r.date), date: r.date,
        fgId: r.fg.id, fgKode: r.fg.kodeFG, fgName: r.fg.deskripsi,
        noBom: r.bom.noBom, orderQty: r.orderQty,
        lines: e.prLines.map((l) => ({
          code: l.materialCode, name: l.name, unit: l.unit, qty: l.prQty, onHand: l.onHand,
          remark: l.stocked ? "Shortage vs stock" : "Non-stock / direct buy",
        })),
      };
      store.saveRequest(prDoc);
    }
    const rec: SimRecord = {
      id: store.uid("SIM"),
      noSim: `SIM-${Engine.pad(store.nextSeq("sim"), 4)}`,
      date: r.date, fgId: r.fg.id, fgKode: r.fg.kodeFG, fgName: r.fg.deskripsi,
      bomId: r.bom.id, noBom: r.bom.noBom, orderQty: r.orderQty,
      lines: e.lines, mrDocNo: mrDoc ? mrDoc.noDoc : "", prDocNo: prDoc ? prDoc.noDoc : "",
    };
    store.saveSim(rec);
    toast(`Saved ${rec.noSim}${mrDoc ? ` + ${mrDoc.noDoc}` : ""}${prDoc ? ` + ${prDoc.noDoc}` : ""}`, "ok");
    navigate({ to: "/requests" });
  }

  const simRecordFrom = (r: SimResult): SimRecord => ({
    id: "", noSim: "(not saved)", date: r.date, fgId: r.fg.id, fgKode: r.fg.kodeFG,
    fgName: r.fg.deskripsi, bomId: r.bom.id, noBom: r.bom.noBom,
    orderQty: r.orderQty, lines: r.explosion.lines, mrDocNo: "", prDocNo: "",
  });

  return (
    <>
      <PageHead title="Order Simulation" sub="Pick a Finish Good and an incoming order quantity: the approved BOM is exploded line by line, netted against warehouse stock, and split into a Material Request (issue from stock) and a Purchase Request (shortage / non-stock buy)." />
      <Card title="Simulation input" actions={<Btn variant="primary" onClick={run}>Run simulation</Btn>}>
        <div className="form-grid">
          <Field label="Finish Good" hint="Only F/G with a BOM can be simulated.">
            <Select value={fgId} onChange={setFgId}
              options={([["", "(select Finish Good with BOM)"]] as [string, string][]).concat(withBom.map((f) => [f.id, `${f.kodeFG}  -  ${f.deskripsi}`] as [string, string]))} />
          </Field>
          <Field label="Incoming order quantity (pcs)">
            <TextInput type="number" step="1" min="1" value={String(qty)} onChange={(e) => setQty(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Simulation date">
            <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
      </Card>
      {result && <SimulationResult result={result} canWrite={canWrite} onGenerate={() => generateDocs(result)} onPrint={() => printSimulation(simRecordFrom(result), db)} />}
      <SimulationHistory sims={db.sims} db={db} canWrite={canWrite} />
    </>
  );
}

function SimulationResult(props: { result: SimResult; canWrite: boolean; onGenerate(): void; onPrint(): void }) {
  const r = props.result;
  const e = r.explosion;
  const cols: Col<ExplodedLine>[] = [
    { label: "Sec", render: (l) => <Tag>{l.section === "FORMULA" ? "A" : "B"}</Tag> },
    { label: "Item Code", cls: "mono", render: (l) => l.materialCode },
    { label: "Description", render: (l) => l.name },
    { label: "Qty/Unit", cls: "num", render: (l) => Engine.fmtNum(l.perUnit) },
    { label: "Loss %", cls: "num", render: (l) => (l.lossPct ? Engine.fmtNum(l.lossPct) : "-") },
    { label: "Gross Req", cls: "num", render: (l) => <b>{Engine.fmtNum(l.gross)}</b> },
    { label: "On Hand", cls: "num", render: (l) => Engine.fmtNum(l.onHand) },
    {
      label: "MR (issue)", cls: "num",
      render: (l) => l.mrQty > 0 ? <span style={{ color: "var(--green)", fontWeight: 700 }}>{Engine.fmtNum(l.mrQty)}</span> : "-",
    },
    {
      label: "PR (buy)", cls: "num",
      render: (l) => l.prQty > 0 ? <span style={{ color: "var(--red)", fontWeight: 700 }}>{Engine.fmtNum(l.prQty)}</span> : "-",
    },
    { label: "Supported", render: (l) => <Tag>{l.supportedBy || "-"}</Tag> },
  ];
  return (
    <Card title={`Requirement plan - ${r.fg.kodeFG} x ${Engine.fmtNum(r.orderQty, 0)} pcs`}
      hint="gross requirement = qty/unit x order qty x (1 + loss%)" tight
      actions={
        <>
          {props.canWrite && <Btn variant="primary" onClick={props.onGenerate}>Generate MR & PR</Btn>}
          <Btn onClick={props.onPrint}>Print plan</Btn>
        </>
      }>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>BOM used</dt><dd className="mono">{r.bom.noBom} rev {r.bom.revision} [{r.bom.status}]</dd>
        <dt>Batch reference</dt>
        <dd>{r.bom.batchSize || "-"} = {Engine.fmtNum(r.bom.batchYield)} pcs, bulk code {r.bom.bulkCode || "-"}</dd>
        <dt>Lines to issue (MR)</dt><dd>{e.mrLines.length} {e.mrLines.length === 1 ? "line" : "lines"}</dd>
        <dt>Lines to purchase (PR)</dt><dd>{e.prLines.length} {e.prLines.length === 1 ? "line" : "lines"}</dd>
      </dl>
      <DataTable cols={cols} rows={e.lines} getKey={(l) => l.materialCode} emptyText="BOM has no lines." />
    </Card>
  );
}

function SimulationHistory(props: { sims: SimRecord[]; db: ReturnType<typeof useDb>; canWrite: boolean }) {
  const store = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const cols: Col<SimRecord>[] = [
    { label: "No Sim", cls: "mono", render: (r) => r.noSim },
    { label: "Date", cls: "mono", render: (r) => r.date },
    { label: "Finish Good", cls: "mono", render: (r) => r.fgKode },
    { label: "Order Qty", cls: "num", render: (r) => r.orderQty },
    { label: "BOM", cls: "mono", render: (r) => r.noBom },
    { label: "Material Request", cls: "mono", render: (r) => r.mrDocNo || "-" },
    { label: "Purchase Request", cls: "mono", render: (r) => r.prDocNo || "-" },
    {
      label: "",
      render: (r) => (
        <div className="btn-row">
          <Btn onClick={() => printSimulation(r, props.db)}>Print plan</Btn>
          {props.canWrite && <Btn variant="danger" onClick={() =>
            confirm(`Delete simulation ${r.noSim}? Generated MR/PR documents are kept.`, () => {
              store.deleteSim(r.id); toast("Simulation deleted", "ok");
            }, "Yes, delete")}>Delete</Btn>}
        </div>
      ),
    },
  ];
  return (
    <Card title="Simulation history" tight>
      <DataTable cols={cols} rows={props.sims} getKey={(r) => r.id} emptyText="No simulation saved yet." />
    </Card>
  );
}
