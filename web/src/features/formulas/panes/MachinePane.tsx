import type { FormulaMachine, MachineStep, Mixer } from "../../../lib/store/types";
import { Btn, CheckRow, Field, Select, TextInput } from "../../../ui/primitives";

function emptyStep(mixerId: string): MachineStep {
  return {
    materials: [], instruction: "", vessel: "", outputLabel: "", ccp: false, ccpNote: "",
    params: [{ mixerId, batchLabel: "", suhu: "", homogenizer: "", disperser: "", mixer: "", scraper: "", time: "", timeType: "min" }],
  };
}

export function MachinePane({ value, onChange, mixers }: {
  value: FormulaMachine; onChange(next: FormulaMachine): void; mixers: Mixer[];
}) {
  function patchStep(pi: number, si: number, patch: Partial<MachineStep>) {
    onChange({
      ...value,
      phases: value.phases.map((ph, i) => i !== pi ? ph : {
        ...ph, steps: ph.steps.map((st, j) => j !== si ? st : { ...st, ...patch }),
      }),
    });
  }
  function patchParam(pi: number, si: number, patch: { suhu?: string; mixer?: string; time?: string }) {
    const st = value.phases[pi]?.steps[si];
    if (!st) return;
    const base = st.params[0] ?? emptyStep(value.mixerId).params[0];
    patchStep(pi, si, { params: [{ ...base, ...patch }] });
  }
  function removeStep(pi: number, si: number) {
    onChange({
      ...value,
      phases: value.phases.map((ph, i) => i !== pi ? ph : { ...ph, steps: ph.steps.filter((_, j) => j !== si) }),
    });
  }

  return (
    <>
      <div className="form-grid">
        <Field label="Mixer">
          <Select value={value.mixerId} onChange={(v) => {
            const m = mixers.find((x) => x.id === v);
            onChange({ ...value, mixerId: v, mixerName: m?.name ?? "", vessel: m?.vessel ?? "" });
          }} options={[["", "— select mixer —"], ...mixers.filter((m) => m.active).map((m) => [m.id, `${m.name} · ${m.capacityKg} kg`] as [string, string])]} />
        </Field>
        <Field label="Vacuum"><TextInput value={value.vacuum} onChange={(e) => onChange({ ...value, vacuum: e.target.value })} /></Field>
        <Field label="Note"><TextInput value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
      </div>

      {value.phases.map((ph, pi) => (
        <div key={pi} style={{ border: "1px solid #eadfd5", borderRadius: 8, padding: 10, marginTop: 10 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <TextInput style={{ flex: 1 }} value={ph.name} placeholder="Phase name"
              onChange={(e) => onChange({ ...value, phases: value.phases.map((p, i) => i === pi ? { ...p, name: e.target.value } : p) })} />
            <Btn variant="danger" onClick={() => onChange({ ...value, phases: value.phases.filter((_, i) => i !== pi) })}>Remove phase</Btn>
          </div>
          {ph.steps.map((st, si) => (
            <div key={si} style={{ borderTop: "1px solid #f0e7df", marginTop: 8, paddingTop: 8 }}>
              <Field label="Instruction">
                <TextInput value={st.instruction} onChange={(e) => patchStep(pi, si, { instruction: e.target.value })} />
              </Field>
              <div className="form-grid">
                <Field label="Materials (comma separated)">
                  <TextInput value={st.materials.join(", ")}
                    onChange={(e) => patchStep(pi, si, { materials: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
                </Field>
                <Field label="Vessel"><TextInput value={st.vessel} onChange={(e) => patchStep(pi, si, { vessel: e.target.value })} /></Field>
                <Field label="Suhu (°C)"><TextInput value={st.params[0]?.suhu ?? ""} onChange={(e) => patchParam(pi, si, { suhu: e.target.value })} /></Field>
                <Field label="Mixer (Hz)"><TextInput value={st.params[0]?.mixer ?? ""} onChange={(e) => patchParam(pi, si, { mixer: e.target.value })} /></Field>
                <Field label="Time (min)"><TextInput value={st.params[0]?.time ?? ""} onChange={(e) => patchParam(pi, si, { time: e.target.value })} /></Field>
                <Field label="Critical control point">
                  <CheckRow label="CCP" checked={st.ccp} onChange={(v) => patchStep(pi, si, { ccp: v })} />
                </Field>
              </div>
              <Btn onClick={() => removeStep(pi, si)}>Remove step</Btn>
            </div>
          ))}
          <div style={{ marginTop: 8 }}>
            <Btn onClick={() => onChange({
              ...value,
              phases: value.phases.map((p, i) => i === pi ? { ...p, steps: [...p.steps, emptyStep(value.mixerId)] } : p),
            })}>+ Add step</Btn>
          </div>
        </div>
      ))}
      <div style={{ marginTop: 10 }}>
        <Btn onClick={() => onChange({ ...value, phases: [...value.phases, { name: `Phase ${value.phases.length + 1}`, steps: [] }] })}>+ Add phase</Btn>
      </div>
      <p className="hint">Plan 2 captures the phase/step skeleton (instruction, materials, vessel, CCP, temperature/mixer/time). Full
        multi-parameter BMR blocks and lot-size explosion arrive with the Production plan.</p>
    </>
  );
}
