import type { FormulaStab, ObsRow } from "../../../lib/store/types";
import { Btn, Field, Select, TextArea, TextInput } from "../../../ui/primitives";

const COND: [string, string][] = [["TK", "TK"], ["TKUL", "TKUL"], ["T50", "T50"], ["TM", "TM"]];
const OPT: [string, string][] = [["-", "-"], ["OK", "OK"], ["Obs", "Observed"], ["FAIL", "FAIL"]];

export function StabPane({ value, onChange }: { value: FormulaStab; onChange(next: FormulaStab): void }) {
  function patchObs(i: number, patch: Partial<ObsRow>) {
    onChange({ ...value, obs: value.obs.map((o, j) => j === i ? { ...o, ...patch } : o) });
  }
  function update(obs: ObsRow[]) {
    onChange({ ...value, obs, weeksObserved: obs.reduce((m, o) => Math.max(m, Number(o.week) || 0), 0) });
  }
  return (
    <>
      <div className="form-grid">
        <Field label="Start date"><TextInput type="date" value={value.startDate} onChange={(e) => onChange({ ...value, startDate: e.target.value })} /></Field>
        <Field label="Protocol"><TextInput value={value.protocol} placeholder="e.g. 3 months accelerated" onChange={(e) => onChange({ ...value, protocol: e.target.value })} /></Field>
        <Field label="Total weeks"><TextInput type="number" value={value.weeksTotal} onChange={(e) => onChange({ ...value, weeksTotal: Number(e.target.value) })} /></Field>
        <Field label="Weeks observed" hint="Derived from the observation rows"><TextInput value={value.weeksObserved} disabled /></Field>
      </div>
      <h4 style={{ margin: "12px 0 6px" }}>Observations</h4>
      {value.obs.map((o, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <Select style={{ flex: 1 }} value={o.cond} onChange={(v) => patchObs(i, { cond: v })} options={COND} />
          <TextInput style={{ flex: 1 }} type="number" placeholder="Week" value={o.week} onChange={(e) => patchObs(i, { week: Number(e.target.value) })} />
          <Select style={{ flex: 1 }} value={o.status} onChange={(v) => patchObs(i, { status: v })} options={OPT} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={o.note} onChange={(e) => patchObs(i, { note: e.target.value })} />
          <Btn onClick={() => update(value.obs.filter((_, j) => j !== i))}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => update([...value.obs, { cond: "TK", status: "-", week: value.weeksObserved, note: "" }])}>+ Add observation</Btn>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Panel report ref"><TextInput value={value.panelRef} onChange={(e) => onChange({ ...value, panelRef: e.target.value })} /></Field>
        <Field label="Micro report ref"><TextInput value={value.microRef} onChange={(e) => onChange({ ...value, microRef: e.target.value })} /></Field>
        <Field label="Compatibility ref"><TextInput value={value.compatRef} onChange={(e) => onChange({ ...value, compatRef: e.target.value })} /></Field>
        <Field label="Stability report ref"><TextInput value={value.stabRef} onChange={(e) => onChange({ ...value, stabRef: e.target.value })} /></Field>
      </div>
      <Field label="Notes"><TextArea rows={2} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </>
  );
}
