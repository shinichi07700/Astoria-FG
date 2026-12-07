import type { FormulaLab, SpecRow } from "../../../lib/store/types";
import { Btn, Field, TextArea, TextInput } from "../../../ui/primitives";

export function LabPane({ value, onChange }: { value: FormulaLab; onChange(next: FormulaLab): void }) {
  function patchSpec(i: number, patch: Partial<SpecRow>) {
    onChange({ ...value, specs: value.specs.map((s, j) => j === i ? { ...s, ...patch } : s) });
  }
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <>
      <h4 style={{ marginTop: 0 }}>Specification</h4>
      {value.specs.map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <TextInput style={{ flex: 2 }} placeholder="Parameter" value={s.parameter} onChange={(e) => patchSpec(i, { parameter: e.target.value })} />
          <TextInput style={{ flex: 2 }} placeholder="Standard" value={s.std} onChange={(e) => patchSpec(i, { std: e.target.value })} />
          <TextInput style={{ flex: 2 }} placeholder="Method" value={s.method} onChange={(e) => patchSpec(i, { method: e.target.value })} />
          <Btn onClick={() => onChange({ ...value, specs: value.specs.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => onChange({ ...value, specs: [...value.specs, { parameter: "", std: "", method: "" }] })}>+ Add parameter</Btn>

      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Expiry / retest"><TextInput value={value.expiry} onChange={(e) => onChange({ ...value, expiry: e.target.value })} /></Field>
        <Field label="SPR reference"><TextInput value={value.sprRef} onChange={(e) => onChange({ ...value, sprRef: e.target.value })} /></Field>
        <Field label="Storage temperature"><TextInput value={value.storageTemp} onChange={(e) => onChange({ ...value, storageTemp: e.target.value })} /></Field>
        <Field label="pH result"><TextInput type="number" step="0.01" value={value.phResult ?? ""} onChange={(e) => onChange({ ...value, phResult: num(e.target.value) })} /></Field>
        <Field label="Viscosity"><TextInput value={value.viscosity} onChange={(e) => onChange({ ...value, viscosity: e.target.value })} /></Field>
        <Field label="BJ result"><TextInput type="number" step="0.01" value={value.bj ?? ""} onChange={(e) => onChange({ ...value, bj: num(e.target.value) })} /></Field>
        <Field label="Appearance"><TextInput value={value.appearance} onChange={(e) => onChange({ ...value, appearance: e.target.value })} /></Field>
        <Field label="Odor"><TextInput value={value.odor} onChange={(e) => onChange({ ...value, odor: e.target.value })} /></Field>
        <Field label="TPC"><TextInput value={value.tpc} onChange={(e) => onChange({ ...value, tpc: e.target.value })} /></Field>
        <Field label="Yeast & mould"><TextInput value={value.ym} onChange={(e) => onChange({ ...value, ym: e.target.value })} /></Field>
        <Field label="Test date"><TextInput type="date" value={value.testDate} onChange={(e) => onChange({ ...value, testDate: e.target.value })} /></Field>
        <Field label="Lab reference"><TextInput value={value.labRef} onChange={(e) => onChange({ ...value, labRef: e.target.value })} /></Field>
        <Field label="Analyst"><TextInput value={value.analyst} onChange={(e) => onChange({ ...value, analyst: e.target.value })} /></Field>
      </div>
      <Field label="Notes"><TextArea rows={2} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </>
  );
}
