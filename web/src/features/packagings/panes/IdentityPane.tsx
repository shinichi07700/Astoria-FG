import type { Customer, Packaging } from "../../../lib/store/types";
import { Field, Select, TextArea, TextInput } from "../../../ui/primitives";

const BULK_BASE_OPTIONS: [string, string][] = [
  ["", "— not specified —"],
  ["Bulk dari Astoria", "Bulk dari Astoria"],
  ["Bulk dari Customer", "Bulk dari Customer"],
];

export function IdentityPane({
  draft,
  isNew,
  customers,
  onChange,
}: {
  draft: Packaging;
  isNew: boolean;
  customers: Customer[];
  onChange(next: Packaging): void;
}) {
  const bulkOptions: [string, string][] =
    draft.bulkStatus && !BULK_BASE_OPTIONS.some(([v]) => v === draft.bulkStatus)
      ? [...BULK_BASE_OPTIONS, [draft.bulkStatus, draft.bulkStatus]]
      : BULK_BASE_OPTIONS;

  return (
    <div className="wm-panel">
      {draft.sourceDocName && (
        <div className="pkg-source-pill">
          <span>Source FPS PDF:</span> <code>{draft.sourceDocName}</code>
        </div>
      )}
      <div className="form-grid">
        <Field
          label="Packaging Code"
          hint={isNew ? "8-digit code from FPS (NO FG), e.g. 10040300" : "Locked on existing records to keep F/G links intact"}
        >
          <TextInput
            value={draft.id}
            disabled={!isNew}
            placeholder="e.g. 10040300"
            onChange={(e) => onChange({ ...draft, id: e.target.value })}
          />
        </Field>
        <Field label="FPS document no." hint="Reference only — BA/DO letters ignored">
          <TextInput
            value={draft.fpsDocNo}
            placeholder="e.g. CFPSBA-001-03"
            onChange={(e) => onChange({ ...draft, fpsDocNo: e.target.value })}
          />
        </Field>
        <Field label="Document date">
          <TextInput
            value={draft.docDate}
            placeholder="YYYY-MM-DD"
            onChange={(e) => onChange({ ...draft, docDate: e.target.value })}
          />
        </Field>
        <Field label="Customer">
          <Select
            value={draft.customerId}
            onChange={(v) => onChange({ ...draft, customerId: v })}
            options={[["", "— all customers —"], ...customers.map((c) => [c.id, c.name] as [string, string])]}
          />
        </Field>
        <Field label="Product name">
          <TextInput
            value={draft.productName}
            placeholder="e.g. Rapunzel Serum For Lash And Brow"
            onChange={(e) => onChange({ ...draft, productName: e.target.value })}
          />
        </Field>
        <Field label="Netto (mL)">
          <TextInput
            type="number"
            step="0.1"
            value={draft.volumeMl}
            onChange={(e) => onChange({ ...draft, volumeMl: Number(e.target.value) })}
          />
        </Field>
        <Field label="Revision" hint="0–99 (FPS suffix -00 to -99)">
          <TextInput
            type="number"
            min="0"
            max="99"
            step="1"
            value={draft.revisi}
            onChange={(e) => onChange({ ...draft, revisi: e.target.value === "" ? 0 : Number(e.target.value) })}
          />
        </Field>
        <Field label="Fill tolerance (±%)">
          <TextInput
            type="number"
            step="0.1"
            value={draft.fillTolPct}
            onChange={(e) => onChange({ ...draft, fillTolPct: Number(e.target.value) })}
          />
        </Field>
        <Field label="Fill min (mL)">
          <TextInput
            type="number"
            step="0.1"
            value={draft.fillMinMl ?? ""}
            onChange={(e) => onChange({ ...draft, fillMinMl: e.target.value === "" ? null : Number(e.target.value) })}
          />
        </Field>
        <Field label="Fill max (mL)">
          <TextInput
            type="number"
            step="0.1"
            value={draft.fillMaxMl ?? ""}
            onChange={(e) => onChange({ ...draft, fillMaxMl: e.target.value === "" ? null : Number(e.target.value) })}
          />
        </Field>
        <Field label="Storage temperature">
          <TextInput
            value={draft.storageTemp}
            placeholder="e.g. Room temp (15–30°C)"
            onChange={(e) => onChange({ ...draft, storageTemp: e.target.value })}
          />
        </Field>
        <Field label="Mbox quantity">
          <TextInput
            type="number"
            min="0"
            step="1"
            value={draft.mboxQty}
            onChange={(e) => onChange({ ...draft, mboxQty: Number(e.target.value) })}
          />
        </Field>
        <Field label="Bulk supply">
          <Select
            value={draft.bulkStatus}
            onChange={(v) => onChange({ ...draft, bulkStatus: v })}
            options={bulkOptions}
          />
        </Field>
        <Field label="Inkjet syntax">
          <TextInput
            value={draft.inkjetSyntax}
            placeholder="e.g. Batch / Exp. MM YYYY"
            onChange={(e) => onChange({ ...draft, inkjetSyntax: e.target.value })}
          />
        </Field>
      </div>
      <div style={{ marginTop: 10 }}>
        <Field label="Notes">
          <TextArea
            rows={2}
            value={draft.note}
            onChange={(e) => onChange({ ...draft, note: e.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}
