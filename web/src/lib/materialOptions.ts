export const SEDIAAN_OPTIONS: [string, string][] = [
  ["Liquid", "Liquid"],
  ["Powder", "Powder"],
  ["Pigment", "Pigment"],
  ["Fragrance", "Fragrance"],
  ["Flavor", "Flavor"],
  ["Wax", "Wax"],
  ["Pearlize", "Pearlize"],
  ["Premix", "Premix"],
  ["Pasta", "Pasta"],
  ["Crystal", "Crystal"],
  ["Glitter", "Glitter"],
  ["Gel", "Gel"],
  ["Beads", "Beads"],
];

export function sediaanOptionsFor(value: string): [string, string][] {
  if (!value) return [["", "— select sediaan —"], ...SEDIAAN_OPTIONS];
  return SEDIAAN_OPTIONS.some(([known]) => known === value) ? SEDIAAN_OPTIONS : [[value, value], ...SEDIAAN_OPTIONS];
}

export const APPEARANCE_OPTIONS: string[] = [
  "White", "Yellow", "Transparent", "Brown", "Red", "Black", "Blue", "Orange", "Pink",
  "Green", "Purple", "Silver", "Gold", "Milky White", "Light Brown", "Light Yellow",
  "Dark Green", "Maroon", "Nude Brown", "Reddish White", "Yellowish White", "Yellowish", "Cloudy",
];

export function parseAppearance(value: string): string[] {
  const seen = new Set<string>();
  for (const part of String(value ?? "").split(",")) {
    const trimmed = part.trim();
    if (trimmed) seen.add(trimmed);
  }
  return [...seen];
}

export function joinAppearance(values: string[]): string {
  const rank = new Map(APPEARANCE_OPTIONS.map((v, i) => [v, i]));
  const unique = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  unique.sort((a, b) => {
    const ra = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb || a.localeCompare(b);
  });
  return unique.join(", ");
}

export function toggleAppearance(value: string, option: string): string {
  const current = parseAppearance(value);
  return joinAppearance(current.includes(option) ? current.filter((v) => v !== option) : [...current, option]);
}
