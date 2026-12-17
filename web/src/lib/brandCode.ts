const VOWELS = new Set(["A", "E", "I", "O", "U"]);

function clean(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

function lettersOf(name: string): string {
  return clean(name).replace(/[^A-Z]/g, "");
}

function tokensOf(name: string): string[] {
  return clean(name).split(/[^A-Z]+/).filter(Boolean);
}

function skeleton(letters: string): string | null {
  const first = letters.slice(0, 1);
  const consonants = [...letters.slice(1)].filter((ch) => !VOWELS.has(ch));
  const code = (first + consonants.join("")).slice(0, 3);
  return code.length === 3 ? code : null;
}

function soundScore(code: string): number {
  if (/[AEIOU]/.test(code)) return 2;
  if (/Y/.test(code)) return 1;
  return 0;
}

function candidates(name: string): string[] {
  const letters = lettersOf(name);
  if (!letters) return [];
  const tokens = tokensOf(name);
  const out: string[] = [];
  const push = (code: string | null | undefined) => {
    if (!code) return;
    const c = code.slice(0, 3);
    if (/^[A-Z]{3}$/.test(c) && !out.includes(c)) out.push(c);
  };
  if (tokens.length >= 4) push(tokens[0][0] + tokens[tokens.length - 2][0] + tokens[tokens.length - 1][0]);
  else if (tokens.length === 3) push(tokens.map((t) => t[0]).join(""));
  if (letters.length <= 3) {
    push(letters.padEnd(3, "X"));
  } else {
    const skeletonCode = skeleton(letters);
    if (skeletonCode) push(skeletonCode);
    push(letters.slice(0, 3));
    if (tokens.length >= 2) {
      push(tokens[0][0] + tokens[1][0] + (tokens[1][1] ?? ""));
      push(tokens[0][0] + tokens[1].slice(0, 2));
      if (tokens[2]) push(tokens[0][0] + tokens[1][0] + tokens[2][1]);
    }
    for (const t of tokens) push(t.slice(0, 3));
    if (letters.length >= 5) push(letters[0] + letters[2] + letters[4]);
  }
  return out
    .map((code, i) => ({ code, i, score: soundScore(code) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.code);
}

export type BrandCodeTone = "good" | "ok" | "weak";

export interface BrandCodeReview {
  tone: BrandCodeTone;
  label: string;
  note: string;
}

export function reviewBrandCode(code: string): BrandCodeReview {
  const c = String(code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) {
    return { tone: "weak", label: "Incomplete", note: "Code must be three letters." };
  }
  if (/[AEIOU]/.test(c)) {
    return {
      tone: "good",
      label: "Sounds good",
      note: "Reads naturally as a short syllable — easy for humans to say and remember.",
    };
  }
  if (/Y/.test(c)) {
    return {
      tone: "ok",
      label: "Readable",
      note: "Y gives it a vowel sound, so it can still be read aloud.",
    };
  }
  return {
    tone: "weak",
    label: "Hard to pronounce",
    note: "Consonants only — reads as spelled-out initials; check whether it still works for humans.",
  };
}

export function deriveBrandCode(name: string, taken: Iterable<string> = []): string {
  const used = new Set([...taken].map((x) => String(x).trim().toUpperCase()).filter(Boolean));
  const list = candidates(name);
  for (const code of list) if (!used.has(code)) return code;
  const base = list[0];
  if (!base) return "";
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 2; i >= 0; i--) {
    for (const ch of alphabet) {
      const code = base.slice(0, i) + ch + base.slice(i + 1);
      if (!used.has(code)) return code;
    }
  }
  return base;
}
