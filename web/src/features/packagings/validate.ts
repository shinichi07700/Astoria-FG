export function packagingError(p: {
  id: string; volumeMl: number; revisi: number; fillTolPct: number;
  fillMinMl: number | null; fillMaxMl: number | null;
}): string | null {
  if (!p.id.trim()) return "Packaging Code is required";
  if (!(Number(p.volumeMl) > 0)) return "Volume must be greater than 0";
  const rev = Number(p.revisi);
  if (!Number.isFinite(rev) || rev < 0 || rev > 99) return "Revision must be between 0 and 99";
  if (p.fillMinMl != null && p.fillMaxMl != null && p.fillMinMl > p.fillMaxMl) return "Fill max must be ≥ fill min";
  if (p.fillTolPct < 0 || p.fillTolPct > 100) return "Tolerance must be between 0 and 100%";
  return null;
}

export const validatePackaging = packagingError;
