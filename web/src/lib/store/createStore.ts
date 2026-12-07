import { Engine } from "../engine";
import { seed } from "./seed";
import { SEQ_KEYS, type AuditEntry, type Db, type Fg, type Material, type Meta, type Bom } from "./types";

export const STORE_KEY = "astoria_fg_suite_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StoreSync {
  mark(table: string, key: string, op?: "upsert" | "delete"): void;
  markAudit(): void;
  markAll(): void;
  flushSoon(): void;
}

function emptySeq(): Record<string, number> {
  const seq: Record<string, number> = {};
  for (const k of SEQ_KEYS) seq[k] = 0;
  return seq;
}

export function refreshDerived(db: Db): void {
  db.fgs.forEach((f) => {
    if (!(f.brandId && f.seq)) f.kodeFG = Engine.kodeFG(f.ffs, f.fps);
    f.status = Engine.evaluateStatus(
      f.formulaId || f.ffs, f.packagingId || f.fps, f.kodeNA, f.tglExpire, f.discontinue,
    );
  });
}

export function normalizeDb(raw: Partial<Db> | null | undefined): Db {
  const base = raw && raw.meta && Array.isArray(raw.fgs) ? raw : seed();
  const meta: Meta = {
    app: "Astoria F/G Master & BOM Suite",
    version: 1,
    company: "PT ASTORIA PRIMA",
    ...(base.meta ?? {}),
    user: base.meta?.user ?? { name: "User", email: "", role: "PPIC" },
    seq: { ...emptySeq(), ...(base.meta?.seq ?? {}) },
    expWarnDays: base.meta?.expWarnDays ?? 90,
    lastExpiryAudit: base.meta?.lastExpiryAudit ?? "",
    fgStatus: base.meta?.fgStatus ?? {},
  };
  const db: Db = {
    meta,
    fgs: (base.fgs ?? []) as Fg[],
    materials: (base.materials ?? []) as Material[],
    customers: base.customers ?? [],
    brands: base.brands ?? [],
    suppliers: base.suppliers ?? [],
    formulas: base.formulas ?? [],
    formulaLab: base.formulaLab ?? [],
    formulaStab: base.formulaStab ?? [],
    formulaMachine: base.formulaMachine ?? [],
    packagings: base.packagings ?? [],
    mixers: base.mixers ?? [],
    boms: (base.boms ?? []) as Bom[],
    audit: (base.audit ?? []) as AuditEntry[],
  };
  db.packagings.forEach((p) => {
    if (p.volumeMl == null) {
      const lo = Number((p as unknown as { fillMin?: number }).fillMin) || 0;
      const hi = Number((p as unknown as { fillMax?: number }).fillMax) || 0;
      p.volumeMl = lo;
      p.fillTolPct = lo > 0 && hi > lo ? Math.round(((hi - lo) / lo) * 10000) / 100 : 0;
    }
    if (p.fillTolPct == null) p.fillTolPct = 0;
  });
  refreshDerived(db);
  return db;
}

function waktuVal(s: string): number {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(String(s ?? "").trim());
  if (!m) return 0;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).getTime();
}
export function sortFgCompare(a: Fg, b: Fg): number {
  return String(a.kodeFG || "").localeCompare(String(b.kodeFG || ""), undefined, { sensitivity: "base" })
    || String(a.deskripsi || "").localeCompare(String(b.deskripsi || ""), undefined, { sensitivity: "base" });
}
export function sortFgRecentCompare(a: Fg, b: Fg): number {
  return waktuVal(b.waktuUpdate) - waktuVal(a.waktuUpdate) || sortFgCompare(a, b);
}
export function sortFgDescCompare(a: Fg, b: Fg): number {
  return String(a.deskripsi || "").localeCompare(String(b.deskripsi || ""), undefined, { sensitivity: "base" })
    || String(a.kodeFG || "").localeCompare(String(b.kodeFG || ""), undefined, { sensitivity: "base" });
}

export function createStore(opts: {
  storage?: StorageLike;
  seed?: () => Db;
} = {}) {
  const storage = opts.storage ?? window.localStorage;
  const seedFn = opts.seed ?? seed;
  let db: Db;
  let sync: StoreSync | null = null;
  let version = 0;
  const listeners = new Set<() => void>();

  function load(): Db {
    try {
      const raw = storage.getItem(STORE_KEY);
      return normalizeDb(raw ? (JSON.parse(raw) as Partial<Db>) : seedFn());
    } catch {
      return normalizeDb(seedFn());
    }
  }
  db = load();

  function notify() {
    version += 1;
    listeners.forEach((fn) => fn());
  }
  function save(): void {
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
    sync?.flushSoon();
  }
  function hydrate(next: Db): void {
    db = normalizeDb(next);
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
  }
  function setUser(user: Meta["user"]): void {
    db.meta.user = user;
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
  }
  function audit(action: string, entity: string, detail: string): AuditEntry {
    const entry: AuditEntry = {
      ts: Engine.nowWIB(),
      user: db.meta.user.email || db.meta.user.name,
      role: db.meta.user.role,
      action, entity, detail: detail || "",
    };
    db.audit.unshift(entry);
    if (db.audit.length > 1000) db.audit.length = 1000;
    sync?.markAudit();
    notify();
    return entry;
  }
  function nextSeq(key: string): number {
    db.meta.seq[key] = (db.meta.seq[key] || 0) + 1;
    return db.meta.seq[key];
  }
  function uid(prefix: string): string {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, "0")}`;
  }
  function runExpiryAudit(): number {
    const today = Engine.todayISO();
    db.meta.lastExpiryAudit = db.meta.lastExpiryAudit || "";
    db.meta.fgStatus = db.meta.fgStatus || {};
    if (db.meta.lastExpiryAudit === today) return 0;
    const todayMs = Engine.parseDate(today)?.getTime() ?? 0;
    const prev = db.meta.fgStatus;
    const alive: Record<string, 1> = {};
    let flips = 0;
    db.fgs.forEach((f) => {
      alive[f.id] = 1;
      const next = Engine.evaluateStatus(f.ffs, f.fps, f.kodeNA, f.tglExpire, f.discontinue);
      f.status = next;
      const before = prev[f.id];
      prev[f.id] = next;
      if (before !== "Aktif" || next !== "Non Aktif" || f.discontinue) return;
      const d = Engine.parseDate(f.tglExpire);
      if (!d || d.getTime() >= todayMs) return;
      const head = `${f.kodeFG} (`;
      const dup = db.audit.some((a) => a.action === "EXPIRE" && a.entity === "Master F/G"
        && a.ts.slice(0, 10) === today && String(a.detail).indexOf(head) === 0);
      if (dup) return;
      db.audit.unshift({
        ts: Engine.nowWIB(), user: "system", role: "Regulatory gate", action: "EXPIRE", entity: "Master F/G",
        detail: `${head}${f.deskripsi}) - NA ${f.kodeNA || "-"} expired ${Engine.toISO(f.tglExpire)}; status Aktif → Non Aktif (auto)`,
      });
      flips += 1;
      sync?.markAudit();
    });
    Object.keys(prev).forEach((id) => { if (!alive[id]) delete prev[id]; });
    if (db.audit.length > 1000) db.audit.length = 1000;
    db.meta.lastExpiryAudit = today;
    save();
    return flips;
  }
  function matMap(): Record<string, Material> {
    const out: Record<string, Material> = {};
    db.materials.forEach((m) => { out[m.code] = m; });
    return out;
  }
  function fgById(id: string): Fg | null {
    return db.fgs.find((f) => f.id === id) ?? null;
  }
  function bomByFg(fgId: string): Bom | null {
    return db.boms.filter((b) => b.fgId === fgId).sort((a, b) => b.revision - a.revision)[0] ?? null;
  }

  return {
    get: () => db,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    version: () => version,
    bindSync(next: StoreSync | null) { sync = next; },
    setUser, save, hydrate, audit, nextSeq, uid, runExpiryAudit,
    matMap, fgById, bomByFg,
  };
}

export type StoreApi = ReturnType<typeof createStore>;
