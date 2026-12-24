import { useRef, useState } from "react";
import { Engine } from "../../lib/engine";
import { FORMULA_CATEGORIES } from "../../lib/categories";
import { importPdf } from "../../lib/ocr";
import type { InvokeClient, OcrKind } from "../../lib/ocr";
import { getSupabase } from "../../lib/supabase";
import type { Formula, FormulaLab, FormulaMachine, FormulaStab, FormulaLine } from "../../lib/store/types";
import { useDb, useStore } from "../../store/StoreProvider";
import {
  Btn, ComboBox, Field, Modal, Select, TextArea, TextInput, useToast,
} from "../../ui/primitives";
import { emptyLab, emptyMachine, emptyStab, stabRollup, sumPct } from "./helpers";
import { mapToFormulaDraft, mapToLabDraft, mapToMachineDraft, mapToStabDraft } from "./ocrDrafts";
import { LabPane } from "./panes/LabPane";
import { StabPane } from "./panes/StabPane";
import { MachinePane } from "./panes/MachinePane";

type Tab = "comp" | "lab" | "stab" | "machine";

const KIND: Record<Tab, OcrKind> = { comp: "formula", lab: "lab", stab: "stab", machine: "machine" };
const DOSAGE_OPTIONS: [string, string][] = [["", "— select dosage form —"], ...Engine.DOSAGE_FORMS];

export function FormulaEditor({ row, isNew, onClose }: { row: Formula; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("comp");
  const [formula, setFormula] = useState<Formula>(() => ({
    ...row,
    lines: row.lines.map((l) => ({ ...l })),
    specialHandling: row.specialHandling.map((s) => ({ ...s })),
  }));
  const [lab, setLab] = useState<FormulaLab>(() => db.formulaLab.find((r) => r.id === row.id) ?? emptyLab(row.id));
  const [stab, setStab] = useState<FormulaStab>(() => db.formulaStab.find((r) => r.id === row.id) ?? emptyStab(row.id));
  const [machine, setMachine] = useState<FormulaMachine>(() => db.formulaMachine.find((r) => r.id === row.id) ?? emptyMachine(row.id));
  const [importInfo, setImportInfo] = useState<{ kind: Tab; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const materialOpts: [string, string][] = db.materials
    .filter((m) => FORMULA_CATEGORIES.has(m.category))
    .map((m) => [m.code, `${m.code} — ${m.name}`]);
  const total = sumPct(formula.lines);
  const balanced = Math.abs(total - 100) < 0.01;
  const hasLab = lab.specs.length > 0 || !!lab.expiry;
  const hasStab = stab.obs.length > 0 || !!stab.protocol;
  const hasMachine = machine.phases.length > 0;

  function patchLine(i: number, patch: Partial<FormulaLine>) {
    setFormula({ ...formula, lines: formula.lines.map((l, j) => j === i ? { ...l, ...patch } : l) });
  }
  function addLine() {
    setFormula({ ...formula, lines: [...formula.lines, { materialCode: "", pct: 0, note: "" }] });
  }
  function removeLine(i: number) {
    setFormula({ ...formula, lines: formula.lines.filter((_, j) => j !== i) });
  }

  /* Imports only fill the form - nothing is persisted until Save all. */
  async function runImport(tabKind: Tab, file: File) {
    setBusy(true);
    try {
      const payload = await importPdf(getSupabase() as unknown as InvokeClient, file, { kind: KIND[tabKind] });
      if (tabKind === "comp") {
        const { draft, warnings } = mapToFormulaDraft(payload, db);
        setFormula((f) => ({
          ...draft,
          id: f.id || draft.id,
          lines: draft.lines.length ? draft.lines : f.lines,
        }));
        setImportInfo({ kind: tabKind, warnings });
      } else if (tabKind === "lab") {
        const { draft, warnings } = mapToLabDraft(payload, db);
        setLab({ ...draft, id: formula.id || draft.id });
        setImportInfo({ kind: tabKind, warnings });
      } else if (tabKind === "stab") {
        const { draft, warnings } = mapToStabDraft(payload, db);
        setStab({ ...draft, id: formula.id || draft.id });
        setImportInfo({ kind: tabKind, warnings });
      } else {
        const { draft, warnings } = mapToMachineDraft(payload, db);
        setMachine({ ...draft, id: formula.id || draft.id });
        setImportInfo({ kind: tabKind, warnings });
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "err");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const id = formula.id.trim();
    if (!id) return toast("Formula code is required", "err");
    if (!(Number(formula.bj) > 0)) return toast("BJ must be greater than 0", "err");
    if (!formula.dosageForm) return toast("Dosage form is required", "err");
    if (isNew && db.formulas.some((f) => f.id === id)) return toast("Formula code already exists", "err");
    if (formula.lines.some((l) => !l.materialCode)) return toast("Every composition line needs a material", "err");
    const stamp = { status: "Draft", updated: Engine.todayISO(), by: db.meta.user.name };
    const hadLab = db.formulaLab.some((r) => r.id === row.id);
    const hadStab = db.formulaStab.some((r) => r.id === row.id);
    const hadMachine = db.formulaMachine.some((r) => r.id === row.id);
    const clean: Formula = {
      ...formula, id,
      ...(hadStab || hasStab ? stabRollup(stab) : {}),
      lines: formula.lines.map((l) => ({ ...l, pct: Number(l.pct) || 0 })),
      bj: Number(formula.bj) || 1,
    };
    store.saveMaster("formula", clean, isNew, isNew ? null : row.id);
    if (!isNew || hasLab) store.saveMaster("formulaLab", { ...lab, id, ...stamp }, !hadLab, id);
    if (!isNew || hasStab) store.saveMaster("formulaStab", { ...stab, id, ...stamp }, !hadStab, id);
    if (!isNew || hasMachine) store.saveMaster("formulaMachine", { ...machine, id, ...stamp }, !hadMachine, id);
    toast("Formula saved as Draft", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New Formula Code" : `Edit formula ${row.id}`} onClose={onClose}
      actions={[{ label: "Save all", cls: "primary", onClick: save }]}>
      <div className="btn-row" style={{ marginBottom: 10, alignItems: "center" }}>
        <Btn onClick={() => setTab("comp")} disabled={busy}>{tab === "comp" ? "▸ " : ""}Composition</Btn>
        <Btn onClick={() => setTab("lab")} disabled={busy}>{hasLab ? "✓ " : "— "}Lab specification</Btn>
        <Btn onClick={() => setTab("stab")} disabled={busy}>{hasStab ? "✓ " : "— "}Stability</Btn>
        <Btn onClick={() => setTab("machine")} disabled={busy}>{hasMachine ? "✓ " : "— "}Machine setup</Btn>
        <span style={{ marginLeft: "auto" }} />
        <Btn onClick={() => fileRef.current?.click()} disabled={busy}>Import PDF</Btn>
        <input ref={fileRef} type="file" accept=".pdf,application/pdf" style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void runImport(tab, file);
          }} />
      </div>

      {importInfo && (
        <div className="import-banner">
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1 }}>
              Imported from PDF - review before saving.
              {importInfo.warnings.length > 0 && (
                <ul>{importInfo.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              )}
            </div>
            <Btn onClick={() => setImportInfo(null)}>Dismiss</Btn>
          </div>
        </div>
      )}

      {busy && (
        <div className="wm-importing">
          <div className="spinner" />
          <p>Parsing the PDF - usually 10-30 s</p>
        </div>
      )}

      {!busy && tab === "comp" && (
        <>
          <div className="form-grid">
            <Field label="Formula code"
              hint={isNew ? "Becomes the Formula Code mirror on new F/G rows" : "Changing the code breaks existing F/G links — use a revision formula instead"}>
              <TextInput value={formula.id} disabled={!isNew} onChange={(e) => setFormula({ ...formula, id: e.target.value })} />
            </Field>
            <Field label="Customer" hint="Type to search, or leave blank for all customers">
              <ComboBox value={formula.customerId} onChange={(v) => setFormula({ ...formula, customerId: v })}
                placeholder="Search customer…"
                options={[["", "— all customers —"], ...db.customers.map((c) => [c.id, `${c.id} — ${c.name}`] as [string, string])]} />
            </Field>
            <Field label="Formulator" hint="RND formulator responsible for this formula">
              <ComboBox value={formula.formulatorId} onChange={(v) => setFormula({ ...formula, formulatorId: v })}
                placeholder="Search formulator…"
                options={[["", "— none —"], ...db.formulators.filter((f) => f.active).map((f) => [f.id, `${f.id} — ${f.name}`] as [string, string])]} />
            </Field>
            <Field label="PDR number"><TextInput value={formula.pdrNo} onChange={(e) => setFormula({ ...formula, pdrNo: e.target.value })} /></Field>
            <Field label="Product name"><TextInput value={formula.productName} onChange={(e) => setFormula({ ...formula, productName: e.target.value })} /></Field>
            <Field label="Variant"><TextInput value={formula.variant} onChange={(e) => setFormula({ ...formula, variant: e.target.value })} /></Field>
            <Field label="Category">
              <Select value={formula.kategori} onChange={(v) => setFormula({ ...formula, kategori: v })}
                options={Object.keys(Engine.APP_MAP).map((k) => [k, `${k} (${Engine.APP_MAP[k]})`] as [string, string])} />
            </Field>
            <Field label="Dosage form">
              <Select value={formula.dosageForm} onChange={(v) => setFormula({ ...formula, dosageForm: v })} options={DOSAGE_OPTIONS} />
            </Field>
            <Field label="BJ (specific gravity)">
              <TextInput type="number" step="0.01" value={formula.bj} onChange={(e) => setFormula({ ...formula, bj: Number(e.target.value) })} />
            </Field>
          </div>

          <h4 style={{ margin: "14px 0 6px" }}>Composition</h4>
          {formula.lines.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <div style={{ flex: 3 }}>
                <ComboBox options={materialOpts} value={l.materialCode} onChange={(v) => patchLine(i, { materialCode: v })} />
              </div>
              <TextInput style={{ flex: 1 }} type="number" step="0.0001" placeholder="%" value={l.pct}
                onChange={(e) => patchLine(i, { pct: Number(e.target.value) })} />
              <TextInput style={{ flex: 2 }} placeholder="Note" value={l.note}
                onChange={(e) => patchLine(i, { note: e.target.value })} />
              <Btn onClick={() => removeLine(i)}>×</Btn>
            </div>
          ))}
          <div className="btn-row">
            <Btn onClick={addLine}>+ Add material</Btn>
            <span className={"hint" + (balanced ? "" : " warn")}>
              Σ {total}% {balanced ? "(balanced)" : "(should total 100%)"}
            </span>
          </div>

          <h4 style={{ margin: "14px 0 6px" }}>Special handling</h4>
          {formula.specialHandling.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <TextInput style={{ flex: 1 }} placeholder="Material" value={s.material}
                onChange={(e) => setFormula({ ...formula, specialHandling: formula.specialHandling.map((x, j) => j === i ? { ...x, material: e.target.value } : x) })} />
              <TextInput style={{ flex: 2 }} placeholder="Handling" value={s.handling}
                onChange={(e) => setFormula({ ...formula, specialHandling: formula.specialHandling.map((x, j) => j === i ? { ...x, handling: e.target.value } : x) })} />
              <Btn onClick={() => setFormula({ ...formula, specialHandling: formula.specialHandling.filter((_, j) => j !== i) })}>×</Btn>
            </div>
          ))}
          <Btn onClick={() => setFormula({ ...formula, specialHandling: [...formula.specialHandling, { material: "", handling: "" }] })}>+ Add handling note</Btn>

          <Field label="Notes"><TextArea rows={2} value={formula.note} onChange={(e) => setFormula({ ...formula, note: e.target.value })} /></Field>
        </>
      )}

      {!busy && tab === "lab" && <LabPane value={lab} onChange={setLab} />}
      {!busy && tab === "stab" && <StabPane value={stab} onChange={setStab} />}
      {!busy && tab === "machine" && <MachinePane value={machine} onChange={setMachine} mixers={db.mixers} />}
    </Modal>
  );
}
