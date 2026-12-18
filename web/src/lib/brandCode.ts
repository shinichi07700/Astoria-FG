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

function quoted(xs: string[]): string {
  return xs.map((x) => `"${x}"`).join(", ");
}

interface Candidate {
  code: string;
  detail: string;
}

function pushCandidate(out: Candidate[], code: string, detail: string): void {
  const c = code.slice(0, 3);
  if (/^[A-Z]{3}$/.test(c) && !out.some((x) => x.code === c)) out.push({ code: c, detail });
}

function skeletonCandidate(letters: string): Candidate | null {
  const first = letters.slice(0, 1);
  const rest = letters.slice(1).split("");
  const consonants = rest.filter((ch) => !VOWELS.has(ch));
  const vowels = rest.filter((ch) => VOWELS.has(ch));
  const code = (first + consonants.join("") + vowels.join("")).slice(0, 3);
  if (code.length < 3) return null;
  const consUsed = consonants.slice(0, 2);
  const vowUsed = vowels.slice(0, Math.max(0, 2 - consUsed.length));
  const chunks: string[] = [];
  if (consUsed.length) chunks.push(`${consUsed.length > 1 ? "consonants" : "consonant"} ${quoted(consUsed)}`);
  if (vowUsed.length) chunks.push(`${vowUsed.length > 1 ? "vowels" : "vowel"} ${quoted(vowUsed)}`);
  return {
    code,
    detail: `First letter ${quoted([first])} plus ${chunks.join(" and ")}`,
  };
}

function candidates(name: string): Candidate[] {
  const letters = lettersOf(name);
  if (!letters) return [];
  const tokens = tokensOf(name);
  const out: Candidate[] = [];
  if (tokens.length >= 4) {
    pushCandidate(out, tokens[0][0] + tokens[tokens.length - 2][0] + tokens[tokens.length - 1][0],
      `First letter of the first word ${quoted([tokens[0]])} plus the last two words ${quoted(tokens.slice(-2))}`);
  } else if (tokens.length === 3) {
    pushCandidate(out, tokens.map((t) => t[0]).join(""),
      `First letter of each word: ${quoted(tokens)}`);
  }
  if (letters.length <= 3) {
    if (letters.length === 3) pushCandidate(out, letters, `The name has only three letters, so all of them are used`);
    else pushCandidate(out, letters.padEnd(3, "X"), `The name has fewer than three letters — padded with "X"`);
  } else {
    const sk = skeletonCandidate(letters);
    if (sk) pushCandidate(out, sk.code, `${sk.detail} (vowels skipped unless needed)`);
    pushCandidate(out, letters.slice(0, 3), `First three letters of the name ${quoted([name.trim()])}`);
    if (tokens.length === 2) {
      pushCandidate(out, tokens[0].slice(0, 2) + tokens[1][0],
        `First two letters of ${quoted([tokens[0]])} plus first letter of ${quoted([tokens[1]])}`);
      pushCandidate(out, tokens[0][0] + tokens[1].slice(0, 2),
        `First letter of ${quoted([tokens[0]])} plus first two letters of ${quoted([tokens[1]])}`);
    }
    if (letters.length >= 5) {
      pushCandidate(out, letters[0] + letters[2] + letters[4],
        `1st, 3rd and 5th letters of the name (${quoted([letters[0], letters[2], letters[4]])})`);
    }
  }
  return out;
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

export interface BrandCodeExplanation {
  code: string;
  detail: string;
  skipped: { code: string; detail: string }[];
}

export function explainBrandCode(name: string, taken: Iterable<string> = []): BrandCodeExplanation {
  const used = new Set([...taken].map((x) => String(x).trim().toUpperCase()).filter(Boolean));
  const list = candidates(name);
  const skipped: { code: string; detail: string }[] = [];
  for (const c of list) {
    if (!used.has(c.code)) return { code: c.code, detail: c.detail, skipped };
    skipped.push(c);
  }
  const base = list[0];
  if (!base) return { code: "", detail: "", skipped: [] };
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 2; i >= 0; i--) {
    for (const ch of alphabet) {
      const code = base.code.slice(0, i) + ch + base.code.slice(i + 1);
      if (!used.has(code)) {
        const pos = i === 2 ? "last" : i === 1 ? "middle" : "first";
        return {
          code,
          detail: `All name-based options are taken — changed the ${pos} letter of "${base.code}" (${base.detail}) to "${ch}"`,
          skipped,
        };
      }
    }
  }
  return { code: base.code, detail: base.detail, skipped };
}

export function deriveBrandCode(name: string, taken: Iterable<string> = []): string {
  return explainBrandCode(name, taken).code;
}
