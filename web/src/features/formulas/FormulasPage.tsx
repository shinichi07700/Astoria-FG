import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Formula } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, DataTable, PageHead, Select, Tag, TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { FormulaEditor } from "./FormulaEditor";
import { emptyFormula, stabLamps, sumPct } from "./helpers";

const CATS = ["ALL", ...Object.keys(Engine.APP_MAP)];

export function FormulasPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("formulas");
  const [q, setQ] = useState("");
  const [kat, setKat] = useState("ALL");
  const [editor, setEditor] = useState<{ row: Formula; isNew: boolean } | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.formulas.filter((f) => {
      if (kat !== "ALL" && f.kategori !== kat) return false;
      return !needle || f.id.toLowerCase().includes(needle)
        || f.productName.toLowerCase().includes(needle) || f.variant.toLowerCase().includes(needle);
    }).slice().sort((a, b) => a.id.localeCompare(b.id));
  }, [db.formulas, q, kat]);

  const cols: Col<Formula>[] = [
    { label: "Formula code", render: (f) => <b>{f.id}</b> },
    { label: "Product", render: (f) => f.productName || "—" },
    { label: "Variant", render: (f) => f.variant || "—" },
    { label: "Category", render: (f) => <Tag>{f.kategori || "—"}</Tag> },
    { label: "Dosage form", render: (f) => f.dosageForm || "—" },
    { label: "Composition", render: (f) => `${f.lines.length} lines · Σ ${sumPct(f.lines)}%` },
    {
      label: "Stability",
      render: (f) => (
        <span className="btn-row">
          {stabLamps(f).map(([k, v]) => <Tag key={k}>{k} {v}</Tag>)}
        </span>
      ),
    },
    {
      label: "Actions",
      render: (f) => can ? (
        <div className="btn-row">
          <Btn onClick={() => setEditor({ row: f, isNew: false })}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete formula ${f.id}? Existing F/G rows keep their code.`, () => {
            store.deleteMaster("formula", f.id); toast("Formula deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master Formula (FFS)" sub={`${db.formulas.length} formulas`}
        actions={can ? <Btn variant="primary" onClick={() => setEditor({ row: emptyFormula(), isNew: true })}>New formula</Btn> : undefined} />
      <Card title="Formulas" tight actions={
        <div className="btn-row">
          <TextInput placeholder="Search code, product, variant…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={kat} onChange={setKat} options={CATS.map((c) => [c, c === "ALL" ? "All categories" : c] as [string, string])} />
        </div>
      }>
        <DataTable cols={cols} rows={rows} getKey={(f) => f.id} emptyText="No formulas match." />
      </Card>
      {editor && <FormulaEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
    </>
  );
}
