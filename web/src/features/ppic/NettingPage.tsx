import { useMemo, useState, type ReactNode } from "react";
import { Engine } from "../../lib/engine";
import { Netting, type NetBatch, type NetCalloffLine, type NetLineOut, type NetPrLine, type NetPlan } from "../../lib/netting";
import { sortFgDescCompare, type PpicRunInput, type PpicRunResult } from "../../lib/store/createStore";
import type { Bom, Db, SalesOrder } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import { Btn, Card, ComboBox, DataTable, Field, PageHead, Select, Tag, TextInput, useConfirm, useToast, type Col } from "../../ui/primitives";
import { buildPlanInput } from "./buildPlanInput";
import { printNettingDoc, type NettingRun } from "./print";

const SUB = "Explode a Confirmed Sales Order into bulk + packaging requirements, net them against warehouse stock, route shortfalls to a Purchase Request (Astoria) or a call-off (customer-supplied), and size the bulk over the mixer catalogue. Manual what-if mode is retained.";

const netCell = (v: number) => v > 0
  ? <span style={{ color: "var(--red)", fontWeight: 700 }}>{Engine.fmtNum(v)}</span>
  : "-";

function derivedNetto(bom: Bom | null): string {
  if (!bom || !bom.batchYield) return "";
  return Engine.fmtNum(Number.parseFloat(String(bom.batchSize)) / Number(bom.batchYield));
}

export function NettingPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const canPlan = rbac.canPlan();

  const [mode, setMode] = useState<"so" | "manual">("so");
  const [soId, setSoId] = useState("");
  const [fgId, setFgId] = useState("");
  const [qty, setQty] = useState(1000);
  const [deliv, setDeliv] = useState(Engine.todayISO());
  const [bj, setBj] = useState(1);
  const [loss, setLoss] = useState(3);
  const [run, setRun] = useState<NettingRun | null>(null);
  const [saved, setSaved] = useState<PpicRunResult | null>(null);
  const [supplierSel, setSupplierSel] = useState<Record<string, number>>({});

  const resolveBj = (id: string): number => {
    const bom = store.bomByFg(id);
    const f = bom?.formulaId ? db.formulas.find((x) => x.id === bom.formulaId) : undefined;
    return f && Number(f.bj) > 0 ? Number(f.bj) : 1;
  };
  const custName = (id: string) => db.customers.find((c) => c.id === id)?.name || "-";
  const fgCodeOf = (id: string) => db.fgs.find((f) => f.id === id)?.kodeFG || id || "-";

  const so = mode === "so" ? db.salesOrders.find((s) => s.id === soId) ?? null : null;
  const soOpts = useMemo<[string, string][]>(() => {
    const list = db.salesOrders.slice().sort((a, b) =>
      String(b.deliveryDate || "").localeCompare(String(a.deliveryDate || "")));
    const cust = (id: string) => db.customers.find((c) => c.id === id)?.name || "-";
    const fgCode = (id: string) => db.fgs.find((f) => f.id === id)?.kodeFG || id || "-";
    return ([["", "(select a sales order)"]] as [string, string][]).concat(list.map((s) => [
      s.id, `${s.noSo || s.id}  -  ${cust(s.customerId)}  -  ${fgCode(s.fgId)}  [${s.status}]`,
    ] as [string, string]));
  }, [db.salesOrders, db.customers, db.fgs]);

  const manualFgs = db.fgs
    .filter((f) => f.status === "Aktif" && store.bomByFg(f.id))
    .slice().sort(sortFgDescCompare);
  const fgOpts: [string, string][] = ([["", "(select an Aktif Finish Good with a BOM)"]] as [string, string][])
    .concat(manualFgs.map((f) => [f.id, `${f.kodeFG}  -  ${f.deskripsi || ""}`] as [string, string]));

  function pickSo(id: string) {
    setSoId(id);
    const s = db.salesOrders.find((x) => x.id === id);
    setBj(s ? resolveBj(s.fgId) : 1);
  }
  function pickFg(id: string) {
    setFgId(id);
    setBj(resolveBj(id));
  }

  function runNetting() {
    let fgIdUse: string;
    let qtyUse: number;
    let delivUse: string;
    let customerId: string;
    let soRec: SalesOrder | null = null;
    if (mode === "so") {
      soRec = db.salesOrders.find((s) => s.id === soId) ?? null;
      if (!soRec) return toast("Select a sales order", "err");
      fgIdUse = soRec.fgId;
      qtyUse = Number(soRec.orderQty) || 0;
      delivUse = soRec.deliveryDate || "";
      customerId = soRec.customerId || "";
    } else {
      fgIdUse = fgId;
      qtyUse = qty;
      delivUse = deliv;
      customerId = "";
    }
    const fg = db.fgs.find((f) => f.id === fgIdUse);
    const bom = store.bomByFg(fgIdUse);
    const netto = bom && bom.batchYield ? Number.parseFloat(String(bom.batchSize)) / Number(bom.batchYield) : 0;
    if (!fg) return toast("Select a Finish Good", "err");
    if (qtyUse <= 0) return toast("Order quantity must be positive", "err");
    if (!(netto > 0)) return toast("Netto per unit must be greater than zero (check BOM batch size and yield)", "err");
    if (!delivUse) return toast("Delivery date is required", "err");
    if (!bom) return toast(`No production BOM for ${fg.kodeFG} - netting needs a BOM`, "err");
    if (fg.status !== "Aktif") toast(`Warning: ${fg.kodeFG} is ${fg.status || "not Aktif"}`, "err");

    const bjUse = bj > 0 ? bj : resolveBj(fgIdUse);
    const plan: NetPlan = Netting.plan(buildPlanInput({
      bom, orderQty: qtyUse, nettoPerUnit: netto, bj: bjUse,
      lossFactor: (Number(loss) || 0) / 100, deliveryDate: delivUse,
      materials: db.materials, mixers: db.mixers,
      allocated: (code) => store.allocatedOf(code),
    }));
    setRun({
      mode, soId: soRec?.id ?? "", noSo: soRec?.noSo ?? "", soStatus: soRec?.status ?? "",
      customerId: mode === "so" ? customerId : (bom.customerId || ""),
      fgId: fg.id, fgCode: fg.kodeFG, bomNo: bom.noBom, bomRevision: bom.revision,
      bulkCode: bom.bulkCode, deliveryDate: delivUse, orderQty: qtyUse, bj: bjUse,
      lossFactor: (Number(loss) || 0) / 100, plan,
    });
    setSaved(null);
    setSupplierSel({});
  }

  function savePlan() {
    if (!canPlan) return toast("Only PPIC may save a production plan", "err");
    if (!run) return;
    const commit = () => {
      const matMap = store.matMap();
      const prLines: PpicRunInput["prLines"] = run.plan.prLines.map((l) => {
        const links = matMap[l.materialCode]?.supplierLinks ?? [];
        const chosen = links[supplierSel[l.materialCode] ?? 0] ?? links[0];
        return {
          ...l,
          supplierId: chosen?.supplierId || "",
          supplier: chosen?.supplierId ? db.suppliers.find((s) => s.id === chosen.supplierId)?.name ?? "" : "",
          moq: Number(chosen?.moq) || 0,
          leadDays: Number(chosen?.leadDays) || 0,
        };
      });
      const res = store.savePpicRun({
        soId: run.mode === "so" ? run.soId : "",
        noSo: run.mode === "so" ? run.noSo : "",
        fgId: run.fgId,
        customerId: run.customerId,
        bulkCode: run.bulkCode,
        deliveryDate: run.deliveryDate,
        date: Engine.todayISO(),
        prLines,
        calloffLines: run.plan.calloffLines,
        batches: run.plan.campaign.batches,
      });
      setSaved(res);
      toast(`Plan saved: ${res.prCount} PR, ${res.calloffCount} call-off, ${res.woCount} batch(es)`, "ok");
    };
    if (run.mode === "so" && run.soStatus !== "Confirmed") {
      confirm(`Sales order ${run.noSo} is ${run.soStatus}, not Confirmed. Save a production plan anyway?`, commit, "Save anyway");
    } else if (run.mode === "so") {
      const existing = db.purchaseReqs.some((x) => x.soId === run.soId && x.status === "Open")
        || db.workOrdersBulk.some((x) => x.soId === run.soId && x.status === "Planned");
      if (existing) {
        confirm("This order already has an open plan. Re-running supersedes the previous Open PR / call-off / Planned batches. Continue?", commit, "Re-run plan");
      } else commit();
    } else commit();
  }

  const soBom = so ? store.bomByFg(so.fgId) : null;
  const manualBom = fgId ? store.bomByFg(fgId) : null;

  return (
    <>
      <PageHead title="PPIC Netting & Lot Plan" sub={SUB} />
      <Card title="Plan input" actions={<Btn variant="primary" onClick={runNetting}>Run netting</Btn>}>
        <div className="form-grid">
          <Field label="Mode">
            <Select value={mode} onChange={(v) => setMode(v as "so" | "manual")}
              options={[["so", "From Sales Order"], ["manual", "Manual (what-if)"]]} />
          </Field>
        </div>
        {mode === "so" && (
          <>
            <div className="form-grid">
              <Field label="Sales Order" hint="Confirmed orders drive production planning.">
                <ComboBox options={soOpts} value={soId} placeholder="Type to search sales order…" onChange={pickSo} />
              </Field>
            </div>
            {so && (
              <dl className="kv" style={{ margin: "4px 0 0" }}>
                <dt>Finish Good</dt><dd>{fgCodeOf(so.fgId)} - {db.fgs.find((f) => f.id === so.fgId)?.deskripsi ?? ""}</dd>
                <dt>Customer</dt><dd>{custName(so.customerId)}</dd>
                <dt>Order Qty</dt><dd>{Engine.fmtNum(so.orderQty, 0)} pcs</dd>
                <dt>Netto/unit (from BOM)</dt><dd>{derivedNetto(soBom) || "0"} kg</dd>
                <dt>Delivery</dt><dd>{so.deliveryDate || "-"}</dd>
                <dt>Status</dt><dd>{so.status || "Draft"}</dd>
              </dl>
            )}
          </>
        )}
        {mode === "manual" && (
          <div className="form-grid">
            <Field label="Finish Good" hint="Only Active SKUs with a production BOM.">
              <ComboBox options={fgOpts} value={fgId} placeholder="Type to search Finish Good…" onChange={pickFg} />
            </Field>
            <Field label="Order Qty (pcs)">
              <TextInput type="number" step="1" min="1" value={String(qty)} onChange={(e) => setQty(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Netto/unit (kg, from BOM)">
              <TextInput readOnly value={derivedNetto(manualBom)} disabled
                style={{ background: "#f4f5f7", color: "var(--muted)", cursor: "not-allowed" }} />
            </Field>
            <Field label="Delivery Date">
              <TextInput type="date" value={deliv} onChange={(e) => setDeliv(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="form-grid">
          <Field label="BJ (specific gravity)" hint="Auto-filled from the formula master; editable.">
            <TextInput type="number" step="0.001" min="0" value={String(bj)} onChange={(e) => setBj(Number(e.target.value))} />
          </Field>
          <Field label="Bulk process loss (%)" hint="Overfill / transfer loss on the bulk, on top of per-line loss.">
            <TextInput type="number" step="0.1" min="0" value={String(loss)} onChange={(e) => setLoss(Number(e.target.value))} />
          </Field>
        </div>
      </Card>
      {!canPlan && (
        <div className="hint" style={{ marginTop: 6 }}>
          Read-only for {db.meta.user.role || "your role"} - only PPIC may save a production plan.
        </div>
      )}
      {!run && !db.mixers.length && (
        <div className="hint" style={{ marginTop: 6 }}>
          No mixers in the catalogue yet - the lot plan needs migration 002 (m_mixer) or locally seeded mixers.
        </div>
      )}
      {run && (
        <NettingResult run={run} saved={saved} db={db}
          supplierSel={supplierSel} onSupplier={(code, idx) => setSupplierSel((cur) => ({ ...cur, [code]: idx }))}
          canPlan={canPlan} onSave={savePlan} onPrint={printNettingDoc} />
      )}
    </>
  );
}

function SectionTable(props: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>{props.title}</div>
      {props.children}
    </div>
  );
}

function NettingResult(props: {
  run: NettingRun; saved: PpicRunResult | null; db: Db;
  supplierSel: Record<string, number>; onSupplier(code: string, idx: number): void;
  canPlan: boolean; onSave(): void;
  onPrint: typeof printNettingDoc;
}) {
  const r = props.run;
  const p = r.plan;
  const actions: ReactNode[] = [];
  if (props.canPlan) {
    actions.push(<Btn key="save" variant="primary" onClick={props.onSave}>{props.saved ? "Re-save plan" : "Save plan (PR + call-off + campaign)"}</Btn>);
  }
  if (p.prLines.length) actions.push(<Btn key="pr" onClick={() => props.onPrint("pr", r, props.db)}>Print PR (FR-PP-11)</Btn>);
  if (p.calloffLines.length) actions.push(<Btn key="co" onClick={() => props.onPrint("calloff", r, props.db)}>Print call-off</Btn>);
  if (p.campaign.batchCount) actions.push(<Btn key="lp" onClick={() => props.onPrint("campaign", r, props.db)}>Print lot plan</Btn>);

  const formulaCols: Col<NetLineOut>[] = [
    { label: "Material", cls: "mono", render: (l) => l.materialCode },
    { label: "Name", render: (l) => l.name },
    { label: "Ratio %", cls: "num", render: (l) => Engine.fmtNum(l.pct, 2) },
    { label: "Gross kg", cls: "num", render: (l) => Engine.fmtNum(l.gross) },
    { label: "SOH", cls: "num", render: (l) => Engine.fmtNum(l.soh) },
    { label: "Avail", cls: "num", render: (l) => Engine.fmtNum(l.available) },
    { label: "Net kg", cls: "num", render: (l) => netCell(l.net) },
    { label: "Supply", render: (l) => <Tag>{l.supportedBy || "-"}</Tag> },
  ];
  const packCols: Col<NetLineOut>[] = [
    { label: "Material", cls: "mono", render: (l) => l.materialCode },
    { label: "Name", render: (l) => l.name },
    { label: "Qty/unit", cls: "num", render: (l) => Engine.fmtNum(l.qtyPerUnit) },
    { label: "Scrap %", cls: "num", render: (l) => Engine.fmtNum(l.scrapPct, 2) },
    { label: "Gross", cls: "num", render: (l) => Engine.fmtNum(l.gross) },
    { label: "SOH", cls: "num", render: (l) => Engine.fmtNum(l.soh) },
    { label: "Avail", cls: "num", render: (l) => Engine.fmtNum(l.available) },
    { label: "Net", cls: "num", render: (l) => netCell(l.net) },
    { label: "Supply", render: (l) => <Tag>{l.supportedBy || "-"}</Tag> },
  ];
  const prCols: Col<NetPrLine>[] = [
    { label: "Material", cls: "mono", render: (l) => l.materialCode },
    { label: "Name", render: (l) => l.name },
    {
      label: "Supplier",
      render: (l) => {
        const m = props.db.materials.find((x) => x.code === l.materialCode);
        const links = m?.supplierLinks ?? [];
        if (!links.length) return <span className="hint">-</span>;
        return (
          <Select style={{ width: 160, fontSize: 11 }} value={String(props.supplierSel[l.materialCode] ?? 0)}
            onChange={(v) => props.onSupplier(l.materialCode, Number(v) || 0)}
            options={links.map((lk, i) => [
              String(i),
              `${props.db.suppliers.find((s) => s.id === lk.supplierId)?.name || lk.supplierId} (MOQ ${Engine.fmtNum(lk.moq)}, ${lk.leadDays}d)`,
            ])} />
        );
      },
    },
    { label: "Net", cls: "num", render: (l) => Engine.fmtNum(l.net) },
    { label: "MOQ", cls: "num", render: (l) => (l.moq ? Engine.fmtNum(l.moq) : "-") },
    { label: "Order Qty", cls: "num", render: (l) => <b>{Engine.fmtNum(l.orderQty)}</b> },
    { label: "Unit", cls: "mono", render: (l) => l.unit },
    { label: "Required by", cls: "mono", render: (l) => l.requiredBy },
  ];
  const coCols: Col<NetCalloffLine>[] = [
    { label: "Material", cls: "mono", render: (l) => l.materialCode },
    { label: "Name", render: (l) => l.name },
    { label: "Qty", cls: "num", render: (l) => <b>{Engine.fmtNum(l.qty)}</b> },
    { label: "Unit", cls: "mono", render: (l) => l.unit },
    { label: "Required by", cls: "mono", render: (l) => l.requiredBy || "-" },
  ];
  const batchRows = p.campaign.batches.map((b: NetBatch, i: number) => ({ ...b, seq: i + 1 }));
  const batchCols: Col<NetBatch & { seq: number }>[] = [
    { label: "Batch #", cls: "num", render: (b) => b.seq },
    { label: "Mixer", render: (b) => <span className="mono">{b.mixerName || b.mixerId}</span> },
    { label: "Vessel", render: (b) => b.vessel },
    { label: "Capacity kg", cls: "num", render: (b) => Engine.fmtNum(b.capacityKg, 0) },
    { label: "Planned kg", cls: "num", render: (b) => <b>{Engine.fmtNum(b.plannedKg)}</b> },
  ];

  return (
    <Card title={`Netting result - ${r.fgCode}`} actions={actions} tight>
      <dl className="kv" style={{ marginBottom: 12 }}>
        <dt>Source</dt><dd className="mono">{r.mode === "so" ? `${r.noSo} [${r.soStatus}]` : "Manual what-if"}</dd>
        <dt>Finish Good</dt><dd className="mono">{r.fgCode} x {Engine.fmtNum(r.orderQty, 0)} pcs</dd>
        <dt>BOM</dt><dd className="mono">{r.bomNo} rev {r.bomRevision}</dd>
        <dt>Bulk requirement</dt>
        <dd><b>{Engine.fmtNum(p.grossBulkKg)} kg</b> (BJ {Engine.fmtNum(r.bj)}, loss {Engine.fmtNum(r.lossFactor * 100, 1)}%)</dd>
        <dt>Shortfall</dt><dd>{p.prLines.length} PR line(s), {p.calloffLines.length} call-off(s)</dd>
        <dt>Lot plan</dt><dd>{p.campaign.batchCount} batch(es) over the mixer catalogue</dd>
      </dl>
      {props.saved && (
        <div className="hint" style={{ marginBottom: 10, color: "var(--green)", fontWeight: 600 }}>
          Saved: {[props.saved.reqNo, props.saved.callOffNo, props.saved.campaignNo].filter(Boolean).join("  ·  ")}
        </div>
      )}
      <SectionTable title="Formula explosion (100% ratio basis, scaled to bulk kg)">
        <DataTable cols={formulaCols} rows={p.formula} getKey={(l) => `f-${l.materialCode}`} />
      </SectionTable>
      <SectionTable title="Packaging explosion (per unit x qty x (1 + scrap))">
        <DataTable cols={packCols} rows={p.packaging} getKey={(l) => `k-${l.materialCode}`} />
      </SectionTable>
      <SectionTable title="Purchase Request preview (Astoria shortfall, MOQ-rounded) - FR-PP-11">
        <DataTable cols={prCols} rows={p.prLines} getKey={(l) => l.materialCode}
          emptyText="No Astoria shortfall - stock covers the requirement." />
      </SectionTable>
      <SectionTable title="Call-off preview (customer-supplied components)">
        <DataTable cols={coCols} rows={p.calloffLines} getKey={(l) => l.materialCode}
          emptyText="No customer-supplied shortfall." />
      </SectionTable>
      <SectionTable title="Lot plan - bulk campaign batches">
        <DataTable cols={batchCols} rows={batchRows} getKey={(b) => String(b.seq)}
          emptyText="No mixer catalogue - the lot plan cannot be sized." />
      </SectionTable>
    </Card>
  );
}
