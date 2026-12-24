import type { PackagingVariant } from "../../../lib/store/types";
import { Btn, TextInput } from "../../../ui/primitives";

export function VariantsPane({
  variants,
  onChange,
}: {
  variants: PackagingVariant[];
  onChange(next: PackagingVariant[]): void;
}) {
  function patch(idx: number, update: Partial<PackagingVariant>) {
    onChange(variants.map((v, i) => (i === idx ? { ...v, ...update } : v)));
  }

  function move(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= variants.length) return;
    const copy = variants.slice();
    const [row] = copy.splice(idx, 1);
    copy.splice(target, 0, row);
    onChange(copy);
  }

  return (
    <div className="wm-panel">
      <div className="pkg-sec-head">
        <div>
          <h4>Variants &amp; BPOM NA numbers</h4>
          <p className="hint">
            Record each shade or variant and its BPOM NA code. Variants listed here appear in the Print positions tab.
          </p>
        </div>
        <Btn onClick={() => onChange([...variants, { name: "", na: "" }])}>+ Add variant</Btn>
      </div>

      {variants.length === 0 ? (
        <div className="pkg-empty-box">
          No variants listed yet. Add variants if this packaging formula covers multiple shades or NA registrations.
        </div>
      ) : (
        <table className="editor">
          <thead>
            <tr>
              <th style={{ width: 38 }}>#</th>
              <th>Variant name</th>
              <th style={{ width: 230 }}>BPOM NA number</th>
              <th style={{ width: 112 }}>Order</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => (
              <tr key={i}>
                <td className="mono">{i + 1}</td>
                <td>
                  <TextInput
                    placeholder="e.g. 01 Warm Coral"
                    value={v.name}
                    onChange={(e) => patch(i, { name: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    className="mono"
                    placeholder="NA18xxxxxxxxx (blank if pending)"
                    value={v.na}
                    onChange={(e) => patch(i, { na: e.target.value })}
                  />
                </td>
                <td>
                  <div className="btn-row">
                    <Btn disabled={i === 0} title="Move up" onClick={() => move(i, -1)}>↑</Btn>
                    <Btn disabled={i === variants.length - 1} title="Move down" onClick={() => move(i, 1)}>↓</Btn>
                    <Btn title="Remove variant" onClick={() => onChange(variants.filter((_, j) => j !== i))}>×</Btn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
