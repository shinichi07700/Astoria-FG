import { useState } from "react";
import type { PackagingLine } from "../../../lib/store/types";
import { Btn, ComboBox, Select, TextInput } from "../../../ui/primitives";

export function CompositionPane({
  container,
  lines,
  materialOpts,
  unitOf,
  onContainerChange,
  onLinesChange,
}: {
  container: string[];
  lines: PackagingLine[];
  materialOpts: [string, string][];
  unitOf(code: string): string;
  onContainerChange(next: string[]): void;
  onLinesChange(next: PackagingLine[]): void;
}) {
  const [newContainer, setNewContainer] = useState("");

  function addContainer() {
    const val = newContainer.trim();
    if (!val) return;
    if (!container.includes(val)) onContainerChange([...container, val]);
    setNewContainer("");
  }

  function patchLine(idx: number, patch: Partial<PackagingLine>) {
    onLinesChange(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  const astoriaCount = lines.filter((l) => l.supportedBy === "Astoria").length;
  const customerCount = lines.length - astoriaCount;
  const unmatchedCount = lines.filter((l) => !l.materialCode).length;

  return (
    <div className="wm-panel">
      <div className="pkg-subblock">
        <div className="pkg-sec-head">
          <div>
            <h4>Container sub-components</h4>
            <p className="hint">Grouped container items from the FPS (e.g. Bottle, Wiper, Cap, Applicator).</p>
          </div>
        </div>
        <div className="pkg-chip-row">
          {container.length === 0 && <span className="hint">None recorded</span>}
          {container.map((item, i) => (
            <span key={`${item}-${i}`} className="pkg-tag-chip">
              {item}
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() => onContainerChange(container.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="pkg-inline-add">
          <TextInput
            placeholder="Add container sub-component (e.g. Wiper, Cap, Spoolie brush)…"
            value={newContainer}
            onChange={(e) => setNewContainer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addContainer();
              }
            }}
          />
          <Btn onClick={addContainer}>+ Add</Btn>
        </div>
      </div>

      <div className="pkg-subblock">
        <div className="pkg-sec-head">
          <div>
            <h4>Packaging components (kemas)</h4>
            <p className="hint">
              {lines.length} {lines.length === 1 ? "component" : "components"} · {astoriaCount} Astoria · {customerCount} Customer
              {unmatchedCount > 0 && (
                <span className="pkg-warn-inline"> · {unmatchedCount} need material match</span>
              )}
            </p>
          </div>
          <Btn
            onClick={() => onLinesChange([...lines, { materialCode: "", qty: 1, supportedBy: "Customer", note: "" }])}
          >
            + Add component
          </Btn>
        </div>

        {lines.length === 0 ? (
          <div className="pkg-empty-box">
            No packaging components yet. Import an FPS PDF or click <b>+ Add component</b>.
          </div>
        ) : (
          <table className="editor">
            <thead>
              <tr>
                <th>Material</th>
                <th style={{ width: 92 }}>Qty</th>
                <th style={{ width: 48 }}>Unit</th>
                <th style={{ width: 126 }}>Supplied by</th>
                <th style={{ width: 200 }}>Spec / Note</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className={!l.materialCode ? "pkg-row-unmatched" : undefined}>
                  <td>
                    <ComboBox
                      options={materialOpts}
                      value={l.materialCode}
                      placeholder="Select packaging material…"
                      onChange={(v) => patchLine(i, { materialCode: v })}
                    />
                  </td>
                  <td>
                    <TextInput
                      type="number"
                      step="0.0001"
                      value={l.qty}
                      onChange={(e) => patchLine(i, { qty: Number(e.target.value) })}
                    />
                  </td>
                  <td className="hint">{unitOf(l.materialCode)}</td>
                  <td>
                    <Select
                      value={l.supportedBy}
                      onChange={(v) => patchLine(i, { supportedBy: v as PackagingLine["supportedBy"] })}
                      options={[["Astoria", "Astoria"], ["Customer", "Customer"]]}
                    />
                  </td>
                  <td>
                    <TextInput
                      placeholder="e.g. uk 45 x 138 mm"
                      value={l.note}
                      onChange={(e) => patchLine(i, { note: e.target.value })}
                    />
                  </td>
                  <td>
                    <Btn title="Remove component" onClick={() => onLinesChange(lines.filter((_, j) => j !== i))}>×</Btn>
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
