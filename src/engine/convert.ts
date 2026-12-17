import { kedmanee, isThaiChar, THAI_LAYOUT_ASCII } from './layouts';
import { isValidThai, dictCoverage } from './thai';

export type Mode = 'auto' | 'en-th' | 'th-en';
export type Direction = 'en-th' | 'th-en';

export interface Dictionaries {
  th: ReadonlySet<string> | null;
  en: ReadonlySet<string> | null;
}

export interface Segment {
  /** Text exactly as it was in the input. */
  original: string;
  /** The same keystrokes read through the other layout. Equals original for spaces. */
  alt: string;
  /** Whether the converter chose `alt` for the output. */
  applied: boolean;
  /** Which way `alt` converts; null for whitespace and untouchable text. */
  dir: Direction | null;
}

export interface Result {
  segments: Segment[];
  output: string;
  /** Overall direction of the applied changes. */
  direction: Direction | 'mixed' | 'none';
  changedCount: number;
}

const EMPTY: Dictionaries = { th: null, en: null };

// ---------- character mapping ----------

export function enToThai(s: string): string {
  let out = '';
  for (const ch of s) out += kedmanee.enToTh.get(ch) ?? ch;
  return out;
}

/** Thai -> English. ASCII that the Thai layout itself produces (" , . ( ) etc.)
 * is converted only between two Thai characters, where it must have been a key press. */
export function thaiToEn(s: string): string {
  const chars = [...s];
  let out = '';
  chars.forEach((ch, i) => {
    const m = kedmanee.thToEn.get(ch);
    if (m !== undefined) {
      out += m;
      return;
    }
    const a = THAI_LAYOUT_ASCII.get(ch);
    const inner = i > 0 && i < chars.length - 1 && isThaiChar(chars[i - 1]) && isThaiChar(chars[i + 1]);
    out += a !== undefined && inner ? a : ch;
  });
  return out;
}

// ---------- English heuristics ----------

const CONTRACTION = /^([a-z]+)'(s|t|re|ve|ll|d|m)$/;

function isEnglishWord(word: string, en: ReadonlySet<string> | null): boolean {
  const w = word.toLowerCase();
  if (!/^[a-z']+$/.test(w)) return false;
  if (en?.has(w)) return true;
  const c = CONTRACTION.exec(w);
  if (c && (en?.has(c[1]) || ['don', 'can', 'won', 'isn', 'aren', 'doesn', 'didn'].includes(c[1]))) return true;
  return false;
}

function looksEnglish(word: string): boolean {
  if (/^[A-Z]{2,6}$/.test(word)) return true; // acronyms: API, NASA
  if (!/^[A-Za-z]+$/.test(word)) return false;
  if (!/[aeiouy]/i.test(word)) return false;
  return !/[bcdfghjklmnpqrstvwxz]{4}/i.test(word);
}

const URLISH = /(:\/\/|@|^www\.|^#)/i;
const NUMBER = /^[+-]?\d+([.,:/-]\d+)*%?$/;

// ---------- tokenising ----------

type RunKind = 'space' | 'en' | 'th';
interface Run {
  kind: RunKind;
  text: string;
}

/** Split into whitespace, Thai-script runs and ASCII runs. Inside a Thai run,
 * ASCII punctuation the Thai layout can produce stays part of the run. */
export function tokenize(text: string): Run[] {
  const runs: Run[] = [];
  for (const m of text.matchAll(/\s+|\S+/g)) {
    const tok = m[0];
    if (/^\s/.test(tok)) {
      runs.push({ kind: 'space', text: tok });
      continue;
    }
    const hasThai = /[\u0E01-\u0E5B]/.test(tok);
    const hasLatin = /[A-Za-z0-9]/.test(tok);
    if (!hasThai) {
      runs.push({ kind: 'en', text: tok });
    } else if (!hasLatin) {
      runs.push({ kind: 'th', text: tok });
    } else {
      // Mixed token like "iPhoneรุ่นใหม่": split by script; ASCII punctuation
      // goes with the Latin side because there it can be a Thai key.
      for (const part of tok.matchAll(/[\u0E01-\u0E5B]+|[^\u0E01-\u0E5B]+/g)) {
        runs.push({ kind: isThaiChar(part[0][0]) ? 'th' : 'en', text: part[0] });
      }
    }
  }
  return runs;
}

// ---------- decisions ----------

interface Split {
  lead: string;
  core: string;
  trail: string;
}

/** Keep sentence punctuation and brackets at the edges of a Latin run as typed. */
function splitEdges(s: string): Split {
  const m = /^(["(]*)(.*?)([.!?")]*)$/s.exec(s)!;
  // A run made only of edge characters stays as it is.
  if (m[2] === '') return { lead: '', core: s, trail: '' };
  return { lead: m[1], core: m[2], trail: m[3] };
}

function decideEn(core: string, dict: Dictionaries): boolean {
  if (core.length < 2) return false;
  if (URLISH.test(core) || NUMBER.test(core)) return false;
  const th = enToThai(core);
  // Keys 2 and 3 type / and - on the Thai layout; inside a word they mean the
  // Latin reading (v2.0, x-ray) was the intended one.
  if (/[^\u0E01-\u0E5B]/.test(th) || !isValidThai(th)) return false;
  if (isEnglishWord(core, dict.en)) return false;
  if (dict.th) {
    const cov = dictCoverage(th, dict.th);
    return cov >= 0.6 || (!looksEnglish(core) && cov >= 0.3);
  }
  return !looksEnglish(core);
}

function decideTh(run: string, dict: Dictionaries): boolean {
  const en = thaiToEn(run);
  if (!/[A-Za-z]/.test(en)) return false;
  if (!isValidThai(run)) return true;
  if (dict.th?.has(run)) return false;
  const core = splitEdges(en).core;
  return core.length >= 2 && isEnglishWord(core, dict.en);
}

// ---------- public API ----------

export function convert(text: string, mode: Mode = 'auto', dict: Dictionaries = EMPTY): Result {
  const segments: Segment[] = [];
  for (const run of tokenize(text)) {
    if (run.kind === 'space') {
      segments.push({ original: run.text, alt: run.text, applied: false, dir: null });
    } else if (run.kind === 'en') {
      const { lead, core, trail } = splitEdges(run.text);
      if (mode === 'en-th') {
        segments.push({ original: run.text, alt: enToThai(run.text), applied: true, dir: 'en-th' });
      } else {
        const alt = lead + enToThai(core) + trail;
        const applied = mode === 'auto' && decideEn(core, dict);
        segments.push({ original: run.text, alt, applied, dir: alt === run.text ? null : 'en-th' });
      }
    } else {
      const alt = thaiToEn(run.text);
      const applied = mode === 'th-en' || (mode === 'auto' && decideTh(run.text, dict));
      segments.push({ original: run.text, alt, applied, dir: 'th-en' });
    }
  }

  if (mode === 'auto') applyContext(segments, dict);
  for (const s of segments) if (s.alt === s.original) s.applied = false;
  return summarize(segments);
}

/** When most words in the text were typed on the wrong layout, a borderline
 * word next to them almost certainly was too. */
function applyContext(segments: Segment[], dict: Dictionaries): void {
  const words = segments.filter((s) => s.dir !== null);
  if (words.length < 3) return;
  for (const dir of ['en-th', 'th-en'] as const) {
    const same = words.filter((s) => s.dir === dir);
    const applied = same.filter((s) => s.applied).length;
    if (same.length < 3 || applied / same.length < 0.6) continue;
    for (const s of same) {
      if (s.applied) continue;
      if (dir === 'en-th') {
        const core = splitEdges(s.original).core;
        if (core.length >= 2 && isValidThai(enToThai(core)) && !isEnglishWord(core, dict.en) && !URLISH.test(core) && !NUMBER.test(core)) s.applied = true;
      } else if (!(dict.th && dictCoverage(s.original, dict.th) >= 0.8)) {
        s.applied = true;
      }
    }
  }
}

export function summarize(segments: Segment[]): Result {
  let en = 0;
  let th = 0;
  let output = '';
  for (const s of segments) {
    output += s.applied ? s.alt : s.original;
    if (s.applied && s.dir === 'en-th') en++;
    if (s.applied && s.dir === 'th-en') th++;
  }
  const direction = en && th ? 'mixed' : en ? 'en-th' : th ? 'th-en' : 'none';
  return { segments, output, direction, changedCount: en + th };
}
