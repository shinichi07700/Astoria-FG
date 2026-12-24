import { useState } from "react";
import { Engine } from "../../lib/engine";
import { getSupabase } from "../../lib/supabase";
import type { Packaging } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, DataTable, PageHead, TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { normalizePackaging } from "./normalize";
import { PackagingEditor } from "./PackagingEditor";
import { deletePrintPositionImages, type StorageClientLike } from "./printPositionStorage";

export { PackagingEditor } from "./PackagingEditor";

const emptyPackaging = (): Packaging => ({
  id: "", customerId: "", urutanVarian: 0, productName: "", volumeMl: 0, fillTolPct: 0, revisi: 0,
  inkjetSyntax: "", note: "", variants: [], container: [], machines: [], steps: [],
  storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
  fpsDocNo: "", docDate: "", bulkStatus: "", sourceDocName: "", printPositions: [],
});

export function PackagingsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("packagings");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Packaging | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);

  const needle = q.trim().toLowerCase();
  const rows = db.packagings
    .filter((p) =>
      !needle
      || p.id.toLowerCase().includes(needle)
      || p.productName.toLowerCase().includes(needle)
      || (p.fpsDocNo || "").toLowerCase().includes(needle),
    )
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  const cols: Col<Packaging>[] = [
    {
      label: "Packaging Code",
      render: (p) => (
        <div>
          <b className="mono">{p.id}</b>
          {p.fpsDocNo && <div className="hint mono">{p.fpsDocNo}</div>}
        </div>
      ),
    },
    { label: "Customer", render: (p) => (db.customers.find((c) => c.id === p.customerId)?.name ?? p.customerId) || "—" },
    { label: "Product", render: (p) => p.productName || "—" },
    { label: "Netto", cls: "num", render: (p) => `${Engine.fmtNum(p.volumeMl)} mL` },
    { label: "Rev", render: (p) => `r${p.revisi}` },
    {
      label: "Fill band",
      render: (p) => `${p.fillMinMl ?? "—"}–${p.fillMaxMl ?? "—"} mL ±${Engine.fmtNum(p.fillTolPct)}%`,
    },
    { label: "Variants", render: (p) => (p.variants.length ? `${p.variants.length}` : "—") },
    { label: "Components", render: (p) => `${p.lines.length} lines` },
    { label: "Prints", render: (p) => (p.printPositions.length ? `${p.printPositions.length} img` : "—") },
    {
      label: "Actions",
      render: (p) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft(normalizePackaging(p)); setOriginalId(p.id); }}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete packaging ${p.id}? F/G rows keep their code.`, () => {
            const paths = p.printPositions.map((x) => x.storagePath).filter(Boolean);
            store.deleteMaster("packaging", p.id);
            if (paths.length) {
              void deletePrintPositionImages(getSupabase() as unknown as StorageClientLike, paths).catch(() => {});
            }
            toast("Packaging deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead
        title="Master Packaging Code"
        sub={`${db.packagings.length} packaging codes`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyPackaging()); setOriginalId(null); }}>New packaging</Btn> : undefined}
      />
      <Card
        title="Packaging"
        tight
        actions={<TextInput placeholder="Search code, FPS doc or product…" value={q} onChange={(e) => setQ(e.target.value)} />}
      >
        <DataTable cols={cols} rows={rows} getKey={(p) => p.id} emptyText="No packaging codes match." />
      </Card>
      {draft && <PackagingEditor row={draft} isNew={originalId === null} onClose={() => setDraft(null)} />}
    </>
  );
}
