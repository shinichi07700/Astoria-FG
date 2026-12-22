import { useState } from "react";
import {
  Btn, ComboBox, Field, PageHead, TextInput, useToast,
} from "../../ui/primitives";
import { useDb, useStore } from "../../store/StoreProvider";
import { Engine } from "../../lib/engine";
import type { Fg } from "../../lib/store/types";
import { legacyRows, proposeRecode, recodeError, type RecodeState } from "./propose";

export function RecodePage() {
  const db = useDb();
  const store = useStore();
  const rows = legacyRows(db);
  return (
    <>
      <PageHead
        title="SKU Recode"
        actions={<Btn onClick={() => { store.exportCrosswalkCSV(); }}>Export crosswalk CSV</Btn>}
      />
      <p className="hint">
        {rows.length
          ? `${rows.length} legacy SKU(s). Rows are proposed oldest-first; confirm each row (or fix the proposal) to issue its 13-char code. Ids and downstream documents never change; the old code is kept as Legacy Code.`
          : "Nothing to recode - every SKU is on the 13-char scheme."}
      </p>
      {rows.map((f) => <RecodeRow key={f.id} fg={f} />)}
    </>
  );
}

function RecodeRow({ fg }: { fg: Fg }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [st, setSt] = useState<RecodeState>(() => proposeRecode(db, {
    brand: fg.brandId || "",
    formulaId: fg.formulaId || (db.formulas.some((x) => x.id === fg.ffs) ? fg.ffs : ""),
    packagingId: fg.packagingId || (db.packagings.some((x) => x.id === fg.fps) ? fg.fps : ""),
    seq: 0,
    size: "",
  }));
  const [seqText, setSeqText] = useState(String(st.seq));
  const [sizeText, setSizeText] = useState(st.size);

  const seq = Number(seqText) || 0;
  const size = (sizeText || "").toUpperCase();
  const preview = st.brand && st.app && st.form && seq && size
    ? Engine.skuCode({ brand: st.brand, app: st.app, form: st.form, seq, size, rev: st.rev ?? 0 })
    : "(incomplete)";

  function pick(next: Partial<RecodeState>) {
    const p = proposeRecode(db, { ...st, ...next });
    setSt(p);
    setSeqText(String(p.seq));
    setSizeText(p.size);
  }

  function confirmRecode() {
    const cur: RecodeState = { ...st, seq, size };
    const err = recodeError(db, cur);
    if (err) { toast(err, "err"); return; }
    const code = Engine.skuCode({
      brand: cur.brand, app: cur.app, form: cur.form, seq: cur.seq, size: cur.size, rev: cur.rev,
    });
    store.recodeFG(fg.id, {
      brand: cur.brand, formulaId: cur.formulaId, packagingId: cur.packagingId,
      app: cur.app || "", form: cur.form || "", seq: cur.seq, size: cur.size,
      netto: cur.netto || 0, rev: cur.rev || 0,
    });
    toast("Recoded " + fg.kodeFG + " -> " + code);
  }

  const brandOpts: [string, string][] = [
    ["", "(brand)"],
    ...db.brands.map((b): [string, string] => [b.id, b.id + " - " + b.name]),
  ];
  const formulaOpts: [string, string][] = [
    ["", "(formula)"],
    ...db.formulas.map((x): [string, string] => [x.id, x.id + " - " + (x.productName || "")]),
  ];
  const packagingOpts: [string, string][] = [
    ["", "(Packaging Code)"],
    ...db.packagings.map((x): [string, string] => [x.id, x.id + " \u00b7 " + (x.volumeMl || 0) + " mL"]),
  ];

  return (
    <div className="preview-box" style={{ marginBottom: 10 }}>
      <div style={{ marginBottom: 6 }}>
        <span className="mono">{fg.kodeFG}</span>
        <span>{"  " + fg.deskripsi}</span>
      </div>
      <div className="form-grid">
        <Field label="Brand">
          <ComboBox options={brandOpts} value={st.brand} onChange={(v) => pick({ brand: v })} placeholder="Brand..." />
        </Field>
        <Field label="Formula">
          <ComboBox options={formulaOpts} value={st.formulaId} onChange={(v) => pick({ formulaId: v })} placeholder="Formula..." />
        </Field>
        <Field label="Packaging Code">
          <ComboBox options={packagingOpts} value={st.packagingId} onChange={(v) => pick({ packagingId: v })} placeholder="Packaging Code..." />
        </Field>
        <Field label="Seq (override)">
          <TextInput
            type="number" min="1" max="999" style={{ width: 70 }}
            value={seqText} onChange={(e) => setSeqText(e.target.value)}
          />
        </Field>
        <Field label="Size (override)">
          <TextInput
            className="mono" maxLength={1} style={{ width: 50 }}
            value={sizeText} onChange={(e) => setSizeText(e.target.value.toUpperCase())}
          />
        </Field>
        <Field label="New code">
          <span className="mono" style={{ fontWeight: 700 }}>{preview}</span>
        </Field>
      </div>
      <div className="btn-row" style={{ marginTop: 8 }}>
        <Btn variant="primary" onClick={confirmRecode}>Confirm recode</Btn>
      </div>
    </div>
  );
}
