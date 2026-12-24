import { useEffect, useRef, useState } from "react";
import { PACKAGING_CATEGORIES } from "../../lib/categories";
import { importPdf, type InvokeClient } from "../../lib/ocr";
import { getSupabase } from "../../lib/supabase";
import type { Packaging, PrintPosition } from "../../lib/store/types";
import { useDb, useStore } from "../../store/StoreProvider";
import { Btn, Modal, useToast } from "../../ui/primitives";
import { normalizePackaging, parseRevisi } from "./normalize";
import { mapToPackagingDraft } from "./ocrDraft";
import {
  deletePrintPositionImages, resolvePrintPositionUrls, uploadPrintPositionImage,
  validatePrintImage, type StorageClientLike,
} from "./printPositionStorage";
import { validatePackaging } from "./validate";
import { IdentityPane } from "./panes/IdentityPane";
import { VariantsPane } from "./panes/VariantsPane";
import { CompositionPane } from "./panes/CompositionPane";
import { ProcessPane } from "./panes/ProcessPane";
import { PrintPositionsPane } from "./panes/PrintPositionsPane";

type Tab = "identity" | "variants" | "composition" | "process" | "prints";

export function PackagingEditor({
  row,
  isNew,
  onClose,
}: {
  row: Packaging;
  isNew: boolean;
  onClose(): void;
}) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("identity");
  const [draft, setDraft] = useState<Packaging>(() => normalizePackaging(row));
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [importInfo, setImportInfo] = useState<{ fileName: string; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const pdfRef = useRef<HTMLInputElement>(null);
  const sessionUploadsRef = useRef<string[]>([]);
  const removedPathsRef = useRef<string[]>([]);
  const blobUrlsRef = useRef<string[]>([]);
  const savedRef = useRef(false);

  const materialOpts: [string, string][] = db.materials
    .filter((m) => PACKAGING_CATEGORIES.has(m.category))
    .map((m) => [m.code, `${m.code} — ${m.name}`]);
  const unitOf = (code: string) => db.materials.find((m) => m.code === code)?.unit ?? "pcs";

  useEffect(() => {
    let cancelled = false;
    const existing = normalizePackaging(row).printPositions;
    if (!existing.length) return;
    void resolvePrintPositionUrls(getSupabase() as unknown as StorageClientLike, existing)
      .then((urls) => {
        if (!cancelled && Object.keys(urls).length) {
          setPreviews((prev) => ({ ...urls, ...prev }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [row]);

  useEffect(() => {
    const uploads = sessionUploadsRef;
    const blobs = blobUrlsRef;
    const saved = savedRef;
    return () => {
      for (const u of blobs.current) URL.revokeObjectURL(u);
      if (!saved.current && uploads.current.length) {
        void deletePrintPositionImages(getSupabase() as unknown as StorageClientLike, uploads.current).catch(() => {});
      }
    };
  }, []);

  async function runImport(file: File) {
    setBusy(true);
    try {
      const payload = await importPdf(getSupabase() as unknown as InvokeClient, file, { kind: "packaging" });
      const { draft: parsed, warnings, fileName } = mapToPackagingDraft(payload, db);
      setDraft((prev) => ({
        ...prev,
        ...parsed,
        id: isNew ? (parsed.id || prev.id) : prev.id,
        printPositions: prev.printPositions,
      }));
      setImportInfo({ fileName: fileName || file.name, warnings });
      toast("FPS PDF imported — review all tabs before saving", "ok");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "err");
    } finally {
      setBusy(false);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    for (const f of list) {
      const err = validatePrintImage(f);
      if (err) {
        toast(`${f.name}: ${err}`, "err");
        return;
      }
    }
    setUploading(true);
    try {
      const client = getSupabase() as unknown as StorageClientLike;
      const added: PrintPosition[] = [];
      const newPreviews: Record<string, string> = {};
      for (const file of list) {
        const meta = await uploadPrintPositionImage(client, draft.id || "draft", file);
        sessionUploadsRef.current.push(meta.storagePath);
        const blobUrl = URL.createObjectURL(file);
        blobUrlsRef.current.push(blobUrl);
        newPreviews[meta.id] = blobUrl;
        added.push({ ...meta, caption: "", variant: "" });
      }
      setPreviews((prev) => ({ ...prev, ...newPreviews }));
      setDraft((prev) => ({ ...prev, printPositions: [...prev.printPositions, ...added] }));
      toast(added.length === 1 ? "Placement image uploaded" : `${added.length} placement images uploaded`, "ok");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "err");
    } finally {
      setUploading(false);
    }
  }

  async function replaceFile(id: string, file: File) {
    const err = validatePrintImage(file);
    if (err) return toast(err, "err");
    setUploading(true);
    try {
      const client = getSupabase() as unknown as StorageClientLike;
      const meta = await uploadPrintPositionImage(client, draft.id || "draft", file);
      sessionUploadsRef.current.push(meta.storagePath);
      const blobUrl = URL.createObjectURL(file);
      blobUrlsRef.current.push(blobUrl);
      const old = draft.printPositions.find((p) => p.id === id);
      if (old?.storagePath) removedPathsRef.current.push(old.storagePath);
      setPreviews((prev) => ({ ...prev, [id]: blobUrl }));
      setDraft((prev) => ({
        ...prev,
        printPositions: prev.printPositions.map((p) =>
          p.id === id
            ? {
              ...p,
              storagePath: meta.storagePath,
              fileName: meta.fileName,
              contentType: meta.contentType,
              sizeBytes: meta.sizeBytes,
            }
            : p,
        ),
      }));
      toast("Placement image replaced", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setUploading(false);
    }
  }

  function updatePrintPosition(id: string, patch: Partial<Pick<PrintPosition, "caption" | "variant">>) {
    setDraft((prev) => ({
      ...prev,
      printPositions: prev.printPositions.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  function removePrintPosition(id: string) {
    const target = draft.printPositions.find((p) => p.id === id);
    if (target?.storagePath) removedPathsRef.current.push(target.storagePath);
    setDraft((prev) => ({
      ...prev,
      printPositions: prev.printPositions.filter((p) => p.id !== id),
    }));
  }

  function save() {
    const err = validatePackaging(draft);
    if (err) {
      setTab("identity");
      return toast(err, "err");
    }
    const cleanId = draft.id.trim();
    if (isNew && db.packagings.some((p) => p.id === cleanId)) {
      setTab("identity");
      return toast("Packaging Code already exists", "err");
    }
    if (draft.lines.some((l) => !l.materialCode)) {
      setTab("composition");
      return toast("Every component line needs a material", "err");
    }
    const cleanVariants = draft.variants
      .map((v) => ({ name: v.name.trim(), na: v.na.trim() }))
      .filter((v) => v.name || v.na);
    const cleanSteps = draft.steps
      .map((s) => ({ step: s.step.trim(), param: s.param.trim() }))
      .filter((s) => s.step || s.param);

    const record: Packaging = {
      ...draft,
      id: cleanId,
      revisi: parseRevisi(draft.revisi, 0),
      volumeMl: Number(draft.volumeMl) || 0,
      fillTolPct: Number(draft.fillTolPct) || 0,
      mboxQty: Math.max(0, Math.round(Number(draft.mboxQty) || 0)),
      variants: cleanVariants,
      steps: cleanSteps,
      lines: draft.lines.map((l) => ({ ...l, qty: Number(l.qty) || 0, note: l.note.trim() })),
      printPositions: draft.printPositions.map((p) => ({
        ...p,
        caption: p.caption.trim(),
        variant: p.variant.trim(),
      })),
    };

    store.saveMaster("packaging", record, isNew, isNew ? null : row.id);
    savedRef.current = true;
    const keepPaths = new Set(record.printPositions.map((p) => p.storagePath));
    const orphanPaths = removedPathsRef.current.filter((p) => !keepPaths.has(p));
    if (orphanPaths.length) {
      void deletePrintPositionImages(getSupabase() as unknown as StorageClientLike, orphanPaths).catch(() => {});
    }
    toast("Packaging saved", "ok");
    onClose();
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "identity", label: "Identity" },
    { id: "variants", label: "Variants", count: draft.variants.length },
    { id: "composition", label: "Packaging composition", count: draft.lines.length },
    { id: "process", label: "Packing process", count: draft.steps.length },
    { id: "prints", label: "Print positions", count: draft.printPositions.length },
  ];

  return (
    <Modal
      wide
      title={isNew ? "New Packaging Code" : `Edit packaging ${row.id}`}
      onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}
    >
      <div className="pkg-ed-top">
        <div className="ffs-tabs pkg-tabs" role="tablist" aria-label="Packaging formula sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="ffs-tab"
              disabled={busy}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.count !== undefined && <span className="ffs-tab-n">{t.count}</span>}
            </button>
          ))}
        </div>
        <div className="pkg-import-btn">
          <Btn onClick={() => pdfRef.current?.click()} disabled={busy || uploading}>
            Import FPS PDF
          </Btn>
          <input
            ref={pdfRef}
            type="file"
            accept=".pdf,application/pdf"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void runImport(file);
            }}
          />
        </div>
      </div>

      {importInfo && (
        <div className="import-banner">
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1 }}>
              Imported FPS draft from <b>{importInfo.fileName}</b> — review all tabs before saving.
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
          <p>Parsing the FPS PDF — usually 10–30 s</p>
        </div>
      )}

      {!busy && tab === "identity" && (
        <IdentityPane draft={draft} isNew={isNew} customers={db.customers} onChange={setDraft} />
      )}
      {!busy && tab === "variants" && (
        <VariantsPane
          variants={draft.variants}
          onChange={(variants) => setDraft({ ...draft, variants })}
        />
      )}
      {!busy && tab === "composition" && (
        <CompositionPane
          container={draft.container}
          lines={draft.lines}
          materialOpts={materialOpts}
          unitOf={unitOf}
          onContainerChange={(container) => setDraft({ ...draft, container })}
          onLinesChange={(lines) => setDraft({ ...draft, lines })}
        />
      )}
      {!busy && tab === "process" && (
        <ProcessPane
          machines={draft.machines}
          steps={draft.steps}
          onMachinesChange={(machines) => setDraft({ ...draft, machines })}
          onStepsChange={(steps) => setDraft({ ...draft, steps })}
        />
      )}
      {!busy && tab === "prints" && (
        <PrintPositionsPane
          positions={draft.printPositions}
          variants={draft.variants}
          previews={previews}
          uploading={uploading}
          onUploadFiles={(files) => { void uploadFiles(files); }}
          onReplaceFile={(id, file) => { void replaceFile(id, file); }}
          onUpdate={updatePrintPosition}
          onRemove={removePrintPosition}
        />
      )}
    </Modal>
  );
}
