import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Engine } from "../../lib/engine";
import type { Material } from "../../lib/store/types";
import { useDb, useRbac } from "../../store/StoreProvider";
import { useSession } from "../auth/SessionProvider";
import {
  expiryWatch, feedEntries, readiness, statusCounts, uniqueCodeCount, zeroStock,
  type DashCounts,
} from "./stats";
import "./dashboard.css";

const STATUS_COLORS: Record<string, string> = {
  Aktif: "#9fe8c7",
  "Pending BPOM": "#ffd98a",
  "Non Aktif": "#ffc2c6",
};

const FACET_SVG = (
  <svg className="hero-facet" viewBox="0 0 100 90" aria-hidden="true">
    <polygon points="50,2 38,30 62,30" fill="#ffdade" />
    <polygon points="38,30 26,58 50,58" fill="#f2767c" />
    <polygon points="62,30 50,58 74,58" fill="#e04b52" />
    <polygon points="26,58 14,86 38,86" fill="#8f1a1e" />
    <polygon points="50,58 38,86 62,86" fill="#b12024" />
    <polygon points="74,58 62,86 86,86" fill="#f2767c" />
  </svg>
);

function Donut({ counts, total }: { counts: DashCounts; total: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const pctAktif = total ? Math.round((counts.Aktif || 0) / total * 100) : 0;
  return (
    <div className="donut-box">
      <svg width="138" height="138" viewBox="0 0 138 138" style={{ transform: "rotate(-90deg)" }}>
        {(["Aktif", "Pending BPOM", "Non Aktif"] as const).map((k) => {
          const frac = total ? (counts[k] || 0) / total : 0;
          const s = (
            <circle
              key={k} r={r} cx="69" cy="69" fill="none" stroke={STATUS_COLORS[k]}
              strokeWidth="15" strokeLinecap="butt"
              strokeDasharray={`${(frac * c).toFixed(2)} ${(c - frac * c).toFixed(2)}`}
              strokeDashoffset={(-acc * c).toFixed(2)}
            />
          );
          acc += frac;
          return s;
        })}
      </svg>
      <div className="donut-center"><b>{pctAktif}%</b><span>aktif</span></div>
    </div>
  );
}

function LegendRow({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total ? Math.round(value / total * 100) : 0;
  return (
    <span className="legend-row">
      <i className="legend-dot" style={{ background: STATUS_COLORS[label] }} />
      {label} <b>{value}</b> <span className="lg-pct">{pct}%</span>
    </span>
  );
}

function MeterRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total ? Math.round(value / total * 100) : 0;
  return (
    <div className="hstat">
      <div className="row"><span>{label}</span><b>{value} · {pct}%</b></div>
      <div className="meter"><i style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  );
}

function Tile({ glyph, label, sub, onClick }: { glyph: string; label: string; sub: string; onClick: () => void }) {
  return (
    <button className="dash-tile" type="button" onClick={onClick}>
      <span className="t-ico">{glyph}</span>
      <span className="t-label">{label}</span>
      <span className="t-sub">{sub}</span>
    </button>
  );
}

function Panel({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="panel">
      <h3>{title}</h3>
      <div className="p-sub">{sub}</div>
      {children}
    </section>
  );
}

export function DashboardPage() {
  const db = useDb();
  const rbac = useRbac();
  const session = useSession();
  const navigate = useNavigate();
  const role = session.state === "signedIn" ? session.role : db.meta.user.role;

  const counts = statusCounts(db.fgs);
  const total = db.fgs.length;
  const formulas = uniqueCodeCount(db.fgs, "ffs");
  const kemas = uniqueCodeCount(db.fgs, "fps");
  const dateLine = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta",
  }).format(new Date());

  const warn = db.meta.expWarnDays || 90;
  const watch = expiryWatch(db.fgs, Engine.todayISO());
  const matMap: Record<string, Material> = {};
  db.materials.forEach((m) => { matMap[m.code] = m; });
  const ready = readiness(
    db.boms,
    (id) => db.fgs.find((f) => f.id === id) ?? null,
    matMap,
  );
  const zero = zeroStock(db.materials);
  const feed = feedEntries(db.audit, rbac.canSeeActivity);

  const go = (id: string) => () => navigate({ to: `/${id}` });

  return (
    <>
      <section className="dash-hero">
        <div className="hero-col">
          <div className="hero-kicker">Master List Finish Good · live briefing</div>
          <div className="hero-total">{total}</div>
          <div className="hero-sub">
            finish-good SKUs built from <b>{formulas}</b> formula codes and <b>{kemas}</b> kemas
            codes, with <b>{db.boms.length}</b> BOM on file
          </div>
          <div className="hero-date">
            {dateLine} · {Engine.nowWIB().slice(11, 16)} WIB · {role} on desk
          </div>
        </div>
        <div className="hero-col donut-wrap">
          <Donut counts={counts} total={total} />
          <div className="donut-legend">
            <LegendRow label="Aktif" value={counts.Aktif} total={total} />
            <LegendRow label="Pending BPOM" value={counts["Pending BPOM"]} total={total} />
            <LegendRow label="Non Aktif" value={counts["Non Aktif"]} total={total} />
          </div>
        </div>
        <div className="hero-col hero-status">
          <MeterRow label="Aktif & trade-ready" value={counts.Aktif} total={total} color={STATUS_COLORS.Aktif} />
          <MeterRow label="Waiting BPOM registration" value={counts["Pending BPOM"]} total={total} color={STATUS_COLORS["Pending BPOM"]} />
          <MeterRow label="Non aktif / discontinued" value={counts["Non Aktif"]} total={total} color={STATUS_COLORS["Non Aktif"]} />
        </div>
        {FACET_SVG}
      </section>

      <div className="dash-tiles">
        {rbac.canView("fg") && (rbac.canEditFG() ? (
          <Tile glyph="+" label="New F/G SKU" sub="formula + kemas + regulatory fields" onClick={go("fg")} />
        ) : (
          <Tile glyph="≡" label="Browse Master F/G" sub="view the SKU list & copy codes" onClick={go("fg")} />
        ))}
        {rbac.canView("bom") && (
          <Tile glyph="≡" label="Build a BOM" sub="complete formula & kemas material list" onClick={go("bom")} />
        )}
        {rbac.canView("sim") && (
          <Tile glyph="→" label="Simulate an order" sub="explode BOM into MR / PR" onClick={go("sim")} />
        )}
      </div>

      <div className="dash-grid">
        <Panel
          title="BPOM & expiry watchlist"
          sub={`Every NA registration ordered by urgency - red ≤ 30 days, amber inside the ${warn}-day window, green beyond`}
        >
          {watch.length ? watch.map(({ fg, days }) => {
            const cls = days <= 30 ? "crit" : (days <= warn ? "warn" : "ok");
            return (
              <div className="watch-item" key={fg.id}>
                <span className={`days-chip ${cls}`}>{days < 0 ? "EXP" : `${days}d`}</span>
                <div className="w-body">
                  <div className="w-kode">{fg.kodeFG}</div>
                  <div className="w-desc">{fg.deskripsi}</div>
                </div>
                <div className="w-exp">NA exp {fg.tglExpire}</div>
              </div>
            );
          }) : <div className="empty">No NA registration carries an expiry date yet.</div>}
        </Panel>

        <Panel
          title="PPIC readiness"
          sub="How many pieces each BOM can build from stock on hand right now"
        >
          {ready.length ? ready.map(({ fg, units, constraint }) => {
            const scale = Math.max(1000, units);
            const pct = Math.min(100, Math.round(units / scale * 100));
            return (
              <div className="read-row" key={fg.id}>
                <div className="read-head">
                  <span className="r-name">{fg.deskripsi}</span>
                  <b>≈ {units.toLocaleString("en-US")} pcs</b>
                </div>
                <div className="meter light">
                  <i style={{ width: `${pct}%`, background: "linear-gradient(90deg,var(--accent),var(--rose))" }} />
                </div>
                <div className="constraint">
                  from current warehouse stock · binding constraint: <b>{constraint ? constraint.name : "-"}</b>
                  {constraint ? ` (on hand ${Engine.fmtNum(constraint.stockQty)} ${constraint.unit})` : ""}
                </div>
              </div>
            );
          }) : <div className="empty">No BOM yet - readiness cannot be projected.</div>}
        </Panel>
      </div>

      <div className="dash-grid">
        <Panel title="Warehouse alerts" sub="Zero-stock items block the next production run">
          {zero.length ? zero.map((m) => (
            <span className="alert-chip" key={m.code}><i className="dot" />{m.code} · {m.name}</span>
          )) : <div className="ok-note">Warehouse covers every stocked material - no zero-stock line.</div>}
        </Panel>

        <Panel
          title="Activity feed"
          sub={rbac.isAdmin() ? "Latest changes captured across all modules" : `Latest activity relevant to ${role}`}
        >
          {feed.length ? (
            <div className="feed">
              {feed.map((a, i) => (
                <div className="feed-item" key={i}>
                  <div><b>{a.action}</b> {a.entity} — {a.detail}</div>
                  <div className="f-meta">{a.ts} WIB · {a.user}</div>
                </div>
              ))}
            </div>
          ) : <div className="empty">No activity recorded yet for your role.</div>}
        </Panel>
      </div>
    </>
  );
}
