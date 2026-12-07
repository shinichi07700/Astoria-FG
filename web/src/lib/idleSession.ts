export const LIMIT_MS = 60 * 60 * 1000;
export const WRITE_GAP_MS = 20 * 1000;
export const CHECK_MS = 30 * 1000;
export const ACTIVE_KEY = "astoria_last_active";

function ms(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function expired(
  now: number,
  stored: string | number | null | undefined,
  limit: number,
): boolean {
  const last = ms(stored);
  return last !== null && now - last >= limit;
}

export function shouldWrite(
  now: number,
  stored: string | number | null | undefined,
  gap: number,
): boolean {
  const last = ms(stored);
  return last === null || now - last >= gap;
}

export function startIdleSession(
  onExpire: () => void,
  opts: { limitMs?: number; checkMs?: number; gapMs?: number; storage?: Storage } = {},
): () => void {
  const limit = opts.limitMs ?? LIMIT_MS;
  const checkMs = opts.checkMs ?? CHECK_MS;
  const gap = opts.gapMs ?? WRITE_GAP_MS;
  const storage = opts.storage ?? localStorage;
  let lastWrite = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const read = () => {
    try { return storage.getItem(ACTIVE_KEY); } catch { return null; }
  };
  const write = (value: string) => {
    try { storage.setItem(ACTIVE_KEY, value); } catch { /* private mode */ }
  };
  const touch = () => {
    const now = Date.now();
    if (!shouldWrite(now, lastWrite || read(), gap)) return;
    lastWrite = now;
    write(String(now));
  };
  const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

  touch();
  events.forEach((ev) => window.addEventListener(ev, touch, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", touch);
  timer = setInterval(() => {
    if (expired(Date.now(), read(), limit)) {
      stop();
      onExpire();
    }
  }, checkMs);

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    events.forEach((ev) => window.removeEventListener(ev, touch, { capture: true }));
    document.removeEventListener("visibilitychange", touch);
  }
  return stop;
}
