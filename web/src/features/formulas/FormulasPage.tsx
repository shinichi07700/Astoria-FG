import { Fragment, useState, type KeyboardEvent } from "react";
import { Engine } from "../../lib/engine";
import type { Formula } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import { PageHead, useConfirm, useToast } from "../../ui/primitives";
import { FormulaEditor } from "./FormulaEditor";
import { effectiveStab, emptyFormula, sumPct, type StabSummary } from "./helpers";

const CATS = Object.keys(Engine.APP_MAP);
const DOSAGE_LABEL = new Map<string, string>(Engine.DOSAGE_FORMS);
const STAB = {
  Pass: { cls: "pass", word: "PASS" },
  Running: { cls: "run", word: "RUNNING" },
  Fail: { cls: "fail", word: "FAIL" },
  "-": { cls: "none", word: "NOT SET" },
} as const;
type StabValue = keyof typeof STAB;
const TESTS: [keyof Pick<Formula, "stabTk" | "stabTkul" | "stabT50" | "stabTm">, string, string][] = [
  ["stabTk", "TK", "Thermal cycle"],
  ["stabTkul", "TKUL", "UV cycle"],
  ["stabT50", "T50", "50°C oven"],
  ["stabTm", "TM", "Real-time"],
];
const HUES = ["#4a7fc1", "#5fb3a1", "#9b7bc0", "#e2603f", "#dfb54c", "#7fa05a", "#c0788f", "#8a8a8c"];
type SortKey = "id" | "kat" | "product" | "bj" | "form" | "lines";

function stabOf(v: string) {
  return STAB[(v || "-") as StabValue] ?? STAB["-"];
}
function dosageLabel(code: string) {
  return code ? (DOSAGE_LABEL.get(code) ?? code) : "—";
}
function pct(n: number) {
  return (Math.round(n * 100) / 100).toFixed(2).replace(/\.?0+$/, "") + "%";
}
function Chevron() {
  return <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
}

export function FormulasPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("formulas");
  const [q, setQ] = useState("");
  const [kat, setKat] = useState("");
  const [stab, setStab] = useState("");
  const [page, setPage] = useState(1);
  const [rpp, setRpp] = useState(10);
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "id", dir: 1 });
  const [editor, setEditor] = useState<{ row: Formula; isNew: boolean } | null>(null);

  const customerName = (id: string) => db.customers.find((c) => c.id === id)?.name || "";
  const matName = new Map(db.materials.map((m) => [m.code, m.name]));
  const stabById = new Map(db.formulaStab.map((r) => [r.id, r]));
  const stabFor = (f: Formula): StabSummary => effectiveStab(f, stabById.get(f.id));
  const needle = q.trim().toLowerCase();

  const list = db.formulas.filter((f) => {
    if (kat && (f.kategori || "") !== kat) return false;
    if (needle) {
      const hay = [f.id, f.kategori || "", customerName(f.customerId), f.productName || "", f.variant || "", dosageLabel(f.dosageForm)]
        .join(" ").toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (stab) {
      const st = stabFor(f);
      const v = [st.stabTk, st.stabTkul, st.stabT50, st.stabTm];
      if (stab === "fail" && !v.includes("Fail")) return false;
      if (stab === "run" && !v.includes("Running")) return false;
      if (stab === "pass" && v.some((x) => x !== "Pass")) return false;
      if (stab === "open" && !v.includes("-")) return false;
    }
    return true;
  }).sort((a, b) => {
    let r = 0;
    if (sort.key === "id") r = String(a.id).localeCompare(String(b.id));
    else if (sort.key === "kat") r = String(a.kategori || "").localeCompare(String(b.kategori || ""));
    else if (sort.key === "product") r = String(a.productName || "").localeCompare(String(b.productName || ""));
    else if (sort.key === "bj") r = (Number(a.bj) || 0) - (Number(b.bj) || 0);
    else if (sort.key === "form") r = dosageLabel(a.dosageForm).localeCompare(dosageLabel(b.dosageForm));
    else if (sort.key === "lines") r = a.lines.length - b.lines.length;
    return r * sort.dir;
  });

  const pages = Math.max(1, Math.ceil(list.length / rpp));
  const curPage = Math.min(page, pages);
  const start = (curPage - 1) * rpp;
  const slice = list.slice(start, start + rpp);

  function toggleSort(key: SortKey) {
    setSort((s) => s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 });
  }
  function sortAttr(key: SortKey): "ascending" | "descending" | undefined {
    if (sort.key !== key) return undefined;
    return sort.dir === 1 ? "ascending" : "descending";
  }
  function sortProps(key: SortKey) {
    return {
      "data-sort": key,
      "aria-sort": sortAttr(key),
      tabIndex: 0,
      onClick: () => toggleSort(key),
      onKeyDown: (e: KeyboardEvent<HTMLTableCellElement>) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleSort(key); }
      },
    };
  }
  function clearFilters() {
    setQ(""); setKat(""); setStab(""); setPage(1);
  }
  function toggleOpen(id: string) {
    setOpen((cur) => cur === id ? null : id);
  }
  function remove(f: Formula) {
    confirm(`Delete formula ${f.id}? Existing F/G rows keep their code.`, () => {
      store.deleteMaster("formula", f.id);
      setOpen((cur) => cur === f.id ? null : cur);
      toast("Formula deleted", "ok");
    }, "Yes, delete");
  }

  const pageItems: (number | "…")[] = [];
  for (let p = 1; p <= pages; p++) {
    if (pages <= 6 || p === 1 || p === pages || Math.abs(p - curPage) <= 1) pageItems.push(p);
    else if (pageItems[pageItems.length - 1] !== "…") pageItems.push("…");
  }

  function panel(f: Formula) {
    const lines = f.lines.map((ln) => [matName.get(ln.materialCode) || ln.materialCode, Number(ln.pct) || 0] as [string, number]);
    const hueOf = (l: [string, number], i: number) => l[0] === "Others" ? "#8a8a8c" : HUES[i % HUES.length];
    return (
      <div className="ffs-panel">
        <div>
          <h3>Composition (w/w%)</h3>
          {lines.length ? (
            <>
              <div className="ffs-bar">
                {lines.map((l, i) => (
                  <i key={i} className={l[0] === "Others" ? "txt-dark" : ""}
                    style={{ width: l[1] + "%", background: hueOf(l, i) }}
                    title={l[0] + " " + pct(l[1])}>{l[1] >= 3 ? pct(l[1]) : ""}</i>
                ))}
              </div>
              <ul className="ffs-legend">
                {lines.map((l, i) => (
                  <li key={i}><i style={{ background: hueOf(l, i) }} />{l[0]}<b>{pct(l[1])}</b></li>
                ))}
              </ul>
              <div className="ffs-total"><span>Total</span><b>{pct(sumPct(f.lines))}</b></div>
            </>
          ) : <p style={{ color: "var(--muted)", fontSize: 12 }}>No composition lines yet.</p>}
        </div>
        <div>
          <h3>Stability Tests</h3>
          <div className="ffs-timeline">
            {(() => {
              const st = stabFor(f);
              return TESTS.map((t, i) => {
                const s = stabOf(st[t[0]]);
                return (
                  <div key={t[1]} className={"ffs-tnode " + s.cls}>
                    <span className="dot">{i + 1}</span>
                    <b>{t[1]}</b>
                    <small>{t[2]}</small>
                    <em>{s.word}</em>
                  </div>
                );
              });
            })()}
          </div>
        </div>
        {f.note && <p className="ffs-pnotes"><b>Notes:</b> {f.note}</p>}
        {can && (
          <div className="ffs-actions">
            <button type="button" className="btn btn-sm"
              onClick={(e) => { e.stopPropagation(); setEditor({ row: f, isNew: false }); }}>Edit</button>
            <button type="button" className="btn btn-danger btn-sm"
              onClick={(e) => { e.stopPropagation(); remove(f); }}>Delete</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHead
        title="Master Formula Code"
        sub="Each Formula Code covers composition + product specification + test result + machine setup. Click a row to preview composition & stability; Edit opens the wide modal with all four parts. Maintained by R&D Formula."
        actions={can ? (
          <button type="button" className="btn btn-primary"
            onClick={() => setEditor({ row: emptyFormula(), isNew: true })}>+ New Formula</button>
        ) : undefined}
      />

      <div className="ffs-page">
        <div className="ffs-toolbar">
          <span className="ffs-search">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" placeholder="Search formula code / customer / product…" aria-label="Search formulas"
              value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </span>
          <span className="ffs-sel">
            <select aria-label="Filter by category" value={kat}
              onChange={(e) => { setKat(e.target.value); setPage(1); }}>
              <option value="">Category: all</option>
              {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <Chevron />
          </span>
          <span className="ffs-sel">
            <select aria-label="Filter by stability" value={stab}
              onChange={(e) => { setStab(e.target.value); setPage(1); }}>
              <option value="">Stability: all</option>
              <option value="fail">Has Fail</option>
              <option value="run">Has Running</option>
              <option value="pass">All Pass</option>
              <option value="open">Not complete</option>
            </select>
            <Chevron />
          </span>
          <span className="ffs-count"><b>{list.length}</b> / {db.formulas.length} formulas</span>
        </div>

        <section className="ffs-sheet">
          <div className="ffs-scroll">
            <table className="ffs">
              <thead>
                <tr>
                  <th className="ffs-col ffs-span2" rowSpan={2} {...sortProps("id")}>Formula Code</th>
                  <th className="ffs-grp" colSpan={4}>Identity</th>
                  <th className="ffs-grp" colSpan={4}>Technical</th>
                  <th className="ffs-grp" colSpan={4}>Stability</th>
                  <th className="ffs-span2" rowSpan={2} />
                </tr>
                <tr>
                  <th className="ffs-col" {...sortProps("kat")}>Category</th>
                  <th className="ffs-col">Customer</th>
                  <th className="ffs-col" {...sortProps("product")}>Product <small>(variant)</small></th>
                  <th className="ffs-col" {...sortProps("form")}>Dosage</th>
                  <th className="ffs-col" {...sortProps("bj")}>BJ <small>(g/mL)</small></th>
                  <th className="ffs-col">pH <small>(25°C)</small></th>
                  <th className="ffs-col">Viscosity <small>(cP)</small></th>
                  <th className="ffs-col" {...sortProps("lines")}>Lines</th>
                  <th className="ffs-col">TK</th>
                  <th className="ffs-col">TKUL</th>
                  <th className="ffs-col">T50</th>
                  <th className="ffs-col">TM</th>
                </tr>
              </thead>
              <tbody>
                {slice.map((f) => {
                  const isOpen = open === f.id;
                  const ph = (f.phMin === "" || f.phMin == null) && (f.phMax === "" || f.phMax == null)
                    ? "-"
                    : String(f.phMin) + (f.phMax !== "" && f.phMax != null && f.phMax !== f.phMin ? " – " + f.phMax : "");
                  return (
                    <Fragment key={f.id}>
                      <tr className={"ffs-row" + (isOpen ? " open" : "")} data-id={f.id}
                        tabIndex={0} aria-expanded={isOpen}
                        onClick={() => toggleOpen(f.id)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleOpen(f.id); }
                        }}>
                        <td className="ffs-code"><span className="ffs-mono">{f.id}</span></td>
                        <td className="ffs-kat"><span>{f.kategori || "-"}</span></td>
                        <td className="ffs-cust">{customerName(f.customerId) || "-"}</td>
                        <td className="ffs-prod">
                          <b>{f.productName || "-"}</b>
                          {f.variant && <span>({f.variant})</span>}
                        </td>
                        <td className="ffs-form">{f.dosageForm ? dosageLabel(f.dosageForm) : <span style={{ color: "var(--faint)" }}>—</span>}</td>
                        <td className="ffs-num">{Engine.fmtNum(f.bj)}</td>
                        <td className="ffs-num">{ph}</td>
                        <td className="ffs-num">{f.viscosity || "-"}</td>
                        <td className="ffs-num">{f.lines.length || <span style={{ color: "var(--faint)" }}>0</span>}</td>
                        {(() => {
                          const st = stabFor(f);
                          return TESTS.map((t) => {
                            const s = stabOf(st[t[0]]);
                            return <td key={t[1]} className="ffs-lamps"><span className={"ffs-lamp " + s.cls} title={t[1] + ": " + s.word} /></td>;
                          });
                        })()}
                        <td className="ffs-expc">
                          <button className="ffs-btn-exp" type="button" aria-label={"Toggle details for " + f.id}>
                            <svg width="16" height="16" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
                          </button>
                        </td>
                      </tr>
                      <tr className={"ffs-expander" + (isOpen ? " open" : "")} data-for={f.id}>
                        <td colSpan={14}>
                          <div className="ffs-panel-wrap">
                            <div className="ffs-panel-clip">{panel(f)}</div>
                          </div>
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ffs-empty" hidden={list.length > 0}>
            <svg width="44" height="44" viewBox="0 0 24 24"><path d="M9 3h6M10 3v6.3L4.8 18a2.4 2.4 0 0 0 2.1 3.5h10.2a2.4 2.4 0 0 0 2.1-3.5L14 9.3V3M7.5 15h9" /></svg>
            <h2>No formulas match</h2>
            <p>Adjust the search or filters to see the master list again.</p>
            <button className="btn btn-sm" type="button" onClick={clearFilters}>Clear search &amp; filters</button>
          </div>
          <footer className="ffs-foot">
            <span className="ffs-showing">
              {list.length ? `Showing ${start + 1}–${Math.min(start + rpp, list.length)} of ${list.length}` : "No formulas to show"}
            </span>
            <nav className="ffs-pager" aria-label="Pagination">
              <button className="ffs-pg" type="button" aria-label="Previous page" disabled={curPage === 1}
                onClick={() => setPage(curPage - 1)}>
                <svg width="14" height="14" viewBox="0 0 24 24"><path d="m14 17-5-5 5-5" /></svg>
              </button>
              {pageItems.map((p, i) => p === "…"
                ? <span key={"dots" + i} className="ffs-pg dots">…</span>
                : <button key={p} className="ffs-pg" type="button" aria-current={p === curPage ? "page" : undefined}
                    onClick={() => setPage(p)}>{p}</button>)}
              <button className="ffs-pg" type="button" aria-label="Next page" disabled={curPage === pages}
                onClick={() => setPage(curPage + 1)}>
                <svg width="14" height="14" viewBox="0 0 24 24"><path d="m10 17 5-5-5-5" /></svg>
              </button>
            </nav>
            <label className="ffs-rpp">Rows
              <span className="ffs-sel">
                <select aria-label="Rows per page" value={String(rpp)}
                  onChange={(e) => { setRpp(Number(e.target.value)); setPage(1); }}>
                  <option value="10">10</option>
                  <option value="25">25</option>
                  <option value="50">50</option>
                </select>
                <Chevron />
              </span>
            </label>
          </footer>
        </section>

        {!can && (
          <div className="hint" style={{ marginTop: 6 }}>
            Read-only for {db.meta.user.role || "your role"} - the formula master is maintained by RND Formula.
          </div>
        )}
      </div>

      {editor && <FormulaEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
    </>
  );
}
