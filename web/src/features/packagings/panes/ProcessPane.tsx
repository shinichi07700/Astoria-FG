import { useState } from "react";
import type { PackStep } from "../../../lib/store/types";
import { Btn, TextInput } from "../../../ui/primitives";

export function ProcessPane({
  machines,
  steps,
  onMachinesChange,
  onStepsChange,
}: {
  machines: string[];
  steps: PackStep[];
  onMachinesChange(next: string[]): void;
  onStepsChange(next: PackStep[]): void;
}) {
  const [newMachine, setNewMachine] = useState("");

  function addMachine() {
    const val = newMachine.trim();
    if (!val) return;
    if (!machines.includes(val)) onMachinesChange([...machines, val]);
    setNewMachine("");
  }

  function patchStep(idx: number, update: Partial<PackStep>) {
    onStepsChange(steps.map((s, i) => (i === idx ? { ...s, ...update } : s)));
  }

  function moveStep(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const copy = steps.slice();
    const [row] = copy.splice(idx, 1);
    copy.splice(target, 0, row);
    onStepsChange(copy);
  }

  return (
    <div className="wm-panel">
      <div className="pkg-subblock">
        <div className="pkg-sec-head">
          <div>
            <h4>Packing machines &amp; equipment</h4>
            <p className="hint">Filling, capping, coding, or shrink-tunnel machines listed on the FPS.</p>
          </div>
        </div>
        <div className="pkg-chip-row">
          {machines.length === 0 && <span className="hint">No machines listed</span>}
          {machines.map((m, i) => (
            <span key={`${m}-${i}`} className="pkg-tag-chip">
              {m}
              <button
                type="button"
                aria-label={`Remove ${m}`}
                onClick={() => onMachinesChange(machines.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="pkg-inline-add">
          <TextInput
            placeholder="Add machine (e.g. Filling semi-auto, Inkjet printer, Shrink tunnel)…"
            value={newMachine}
            onChange={(e) => setNewMachine(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addMachine();
              }
            }}
          />
          <Btn onClick={addMachine}>+ Add machine</Btn>
        </div>
      </div>

      <div className="pkg-subblock">
        <div className="pkg-sec-head">
          <div>
            <h4>Packing procedure steps</h4>
            <p className="hint">Ordered packing workflow and QC parameter checks.</p>
          </div>
          <Btn onClick={() => onStepsChange([...steps, { step: "", param: "" }])}>+ Add step</Btn>
        </div>

        {steps.length === 0 ? (
          <div className="pkg-empty-box">
            No packing steps recorded yet. Import an FPS PDF or click <b>+ Add step</b>.
          </div>
        ) : (
          <table className="editor">
            <thead>
              <tr>
                <th style={{ width: 38 }}>#</th>
                <th>Step instruction</th>
                <th style={{ width: 240 }}>Parameter / check</th>
                <th style={{ width: 112 }}>Order</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((s, i) => (
                <tr key={i}>
                  <td className="mono">{i + 1}</td>
                  <td>
                    <TextInput
                      placeholder="e.g. Fill bulk into primary bottle"
                      value={s.step}
                      onChange={(e) => patchStep(i, { step: e.target.value })}
                    />
                  </td>
                  <td>
                    <TextInput
                      placeholder="e.g. Netto 6 mL ± 2%"
                      value={s.param}
                      onChange={(e) => patchStep(i, { param: e.target.value })}
                    />
                  </td>
                  <td>
                    <div className="btn-row">
                      <Btn disabled={i === 0} title="Move up" onClick={() => moveStep(i, -1)}>↑</Btn>
                      <Btn disabled={i === steps.length - 1} title="Move down" onClick={() => moveStep(i, 1)}>↓</Btn>
                      <Btn title="Remove step" onClick={() => onStepsChange(steps.filter((_, j) => j !== i))}>×</Btn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
