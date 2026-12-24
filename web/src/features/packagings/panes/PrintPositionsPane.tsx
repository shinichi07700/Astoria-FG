import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PackagingVariant, PrintPosition } from "../../../lib/store/types";
import { Btn, Select, TextInput } from "../../../ui/primitives";
import { formatBytes } from "../printPositionStorage";

export function PrintPositionsPane({
  positions,
  variants,
  previews,
  uploading,
  onUploadFiles,
  onReplaceFile,
  onUpdate,
  onRemove,
}: {
  positions: PrintPosition[];
  variants: PackagingVariant[];
  previews: Record<string, string>;
  uploading: boolean;
  onUploadFiles(files: FileList | File[]): void;
  onReplaceFile(id: string, file: File): void;
  onUpdate(id: string, patch: Partial<Pick<PrintPosition, "caption" | "variant">>): void;
  onRemove(id: string): void;
}) {
  const [dragging, setDragging] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const variantNames = [...new Set(variants.map((v) => v.name.trim()).filter(Boolean))];
  const lightboxItem = lightboxId ? positions.find((p) => p.id === lightboxId) ?? null : null;

  useEffect(() => {
    if (!lightboxId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setLightboxId(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightboxId]);

  function variantOptionsFor(current: string): [string, string][] {
    const opts: [string, string][] = [["", "All variants (shared packaging)"]];
    for (const name of variantNames) opts.push([name, name]);
    if (current && !variantNames.includes(current)) opts.push([current, `${current} (custom)`]);
    return opts;
  }

  return (
    <div className="wm-panel">
      <div className="pkg-sec-head">
        <div>
          <h4>Sticker &amp; print placement images</h4>
          <p className="hint">
            Upload cropped placement photos separately from the FPS PDF. Tag each photo as shared across all variants or for one specific variant.
          </p>
        </div>
      </div>

      <div
        className={`pkg-drop${dragging ? " dragging" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => !uploading && uploadInputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !uploading) {
            e.preventDefault();
            uploadInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!uploading && e.dataTransfer.files?.length) onUploadFiles(e.dataTransfer.files);
        }}
      >
        <div className="pkg-drop-title">
          {uploading ? "Uploading cropped image…" : "Drop cropped placement images here, or click to browse"}
        </div>
        <div className="hint">PNG, JPG, or WebP · max 5 MB per image · multiple files allowed</div>
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files?.length) onUploadFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            const target = replaceId;
            e.target.value = "";
            setReplaceId(null);
            if (file && target) onReplaceFile(target, file);
          }}
        />
      </div>

      {positions.length === 0 ? (
        <div className="pkg-empty-box">
          No cropped placement images uploaded yet.
        </div>
      ) : (
        <div className="pkg-grid">
          {positions.map((pos) => {
            const src = previews[pos.id];
            return (
              <div key={pos.id} className="pkg-card">
                <button
                  type="button"
                  className="pkg-thumb"
                  title={src ? "Click to enlarge" : "Preview unavailable"}
                  onClick={() => src && setLightboxId(pos.id)}
                >
                  {src ? (
                    <img src={src} alt={pos.caption || pos.fileName || "Print placement"} />
                  ) : (
                    <span className="hint">Loading preview…</span>
                  )}
                </button>
                <div className="pkg-card-body">
                  <label className="field">
                    <span>Caption</span>
                    <TextInput
                      placeholder="e.g. Bottom sticker — Batch & Exp"
                      value={pos.caption}
                      onChange={(e) => onUpdate(pos.id, { caption: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Applies to</span>
                    <Select
                      value={pos.variant}
                      options={variantOptionsFor(pos.variant)}
                      onChange={(v) => onUpdate(pos.id, { variant: v })}
                    />
                  </label>
                  <div className="pkg-card-meta">
                    <span className="hint" title={pos.fileName}>
                      {pos.fileName || "image"} · {formatBytes(pos.sizeBytes)}
                    </span>
                    <div className="btn-row">
                      <Btn disabled={!src} onClick={() => setLightboxId(pos.id)}>Enlarge</Btn>
                      <Btn
                        disabled={uploading}
                        onClick={() => {
                          setReplaceId(pos.id);
                          replaceInputRef.current?.click();
                        }}
                      >
                        Replace
                      </Btn>
                      <Btn variant="danger" disabled={uploading} onClick={() => onRemove(pos.id)}>Remove</Btn>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxItem && previews[lightboxItem.id] && createPortal(
        <div className="pkg-lightbox" onClick={() => setLightboxId(null)}>
          <div className="pkg-lightbox-box" onClick={(e) => e.stopPropagation()}>
            <div className="pkg-lightbox-head">
              <div>
                <b>{lightboxItem.caption || lightboxItem.fileName || "Print placement"}</b>
                <span className="pkg-lightbox-badge">
                  {lightboxItem.variant || "All variants (shared packaging)"}
                </span>
              </div>
              <Btn onClick={() => setLightboxId(null)}>Close</Btn>
            </div>
            <div className="pkg-lightbox-img">
              <img src={previews[lightboxItem.id]} alt={lightboxItem.caption || lightboxItem.fileName} />
            </div>
            <div className="pkg-lightbox-foot hint">
              {lightboxItem.fileName} · {formatBytes(lightboxItem.sizeBytes)}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
