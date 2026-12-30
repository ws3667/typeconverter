import { kedmanee, isThaiChar, THAI_LAYOUT_ASCII } from './layouts';
import { isValidThai, normalizeThai, dictCoverage } from './thai';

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
 * is converted only between two Thai characters, where it must have been a key press.
 * With `edges`, it is converted everywhere: "้ฟะ -> What. */
export function thaiToEn(s: string, edges = false): string {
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
    out += a !== undefined && (edges || inner) ? a : ch;
  });
  return out;
}

/** Best English reading of a Thai run: edge ASCII is a key press only when that spells a word. */
function readThaiRun(run: string, en: ReadonlySet<string> | null): string {
  const full = thaiToEn(run, true);
  const kept = thaiToEn(run);
  if (full === kept) return kept;
  for (let end = run.length; end > 0 && end >= run.length - 3; end--) {
    // Closing punctuation may still be real: "้ฟะ? is What?
    const tail = run.slice(end);
    if (tail && isThaiChar(tail[0])) break;
    const s = thaiToEn(run.slice(0, end), true);
    // A closing capital (atM, forM) is a typed ? ) or " and not a letter.
    if (!/[a-z][A-Z]$/.test(s) && isRealWord(s, en)) return s + tail;
  }
  // The Thai layout types " for W only, so a lone one before a lowercase name is W: "รแ้ฟร is Wichai.
  if (en && /^"[a-z]+$/.test(kept) && !isRealWord(kept.slice(1), en)) return full;
  return kept;
}

// ---------- English heuristics ----------

const CONTRACTION = /^([a-z]+)'(s|t|re|ve|ll|d|m)$/;
/** en.txt also lists hundreds of two-letter codes; these are the ones that are words. */
const SHORT = new Set('am an as at be by do go he hi if in is it me my no of oh ok on or so to up us we'.split(' '));

function isEnglishWord(word: string, en: ReadonlySet<string> | null): boolean {
  const w = word.toLowerCase();
  if (!/^[a-z']+$/.test(w)) return false;
  if (en?.has(w)) return true;
  const c = CONTRACTION.exec(w);
  if (!c) return false;
  return en?.has(c[1]) || (c[2] === 't' && /^(don|can|won|isn|aren|wasn|weren|doesn|didn|hasn|haven|hadn|couldn|shouldn|wouldn|mustn|needn|ain)$/.test(c[1])) || false;
}

/** A word a person would write: any listed word of three letters or more, or a common short one. */
function isRealWord(word: string, en: ReadonlySet<string> | null): boolean {
  return word.length > 2 ? isEnglishWord(word, en) : /^[AaI]$/.test(word) || SHORT.has(word.toLowerCase());
}

/** English words joined or followed by punctuation: "password," "follow-up" "and/or". */
function isEnglishText(core: string, en: ReadonlySet<string> | null): boolean {
  if (isEnglishWord(core, en)) return true;
  // An open bracket or = at the end is a Thai key: div[ is กรอบ.
  if (/[[=\\]$/.test(core) || (core.endsWith(']') && !core.includes('['))) return false;
  const bare = core.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
  if (bare.length >= 3 && isEnglishWord(bare, en)) return true;
  if (/^[A-Za-z]{2}[,;:]$/.test(core)) return isRealWord(bare, en);
  const parts = core.match(/[A-Za-z]+/g) ?? [];
  return parts.some((p) => p.length >= 3) && parts.every((p) => isRealWord(p, en));
}

function looksEnglish(word: string): boolean {
  if (/^[A-Z]{2,6}$/.test(word)) return true; // acronyms: API, NASA
  if (!/^[A-Za-z]+$/.test(word)) return false;
  if (!/[aeiouy]/i.test(word)) return false;
  return !/[bcdfghjklmnpqrstvwxz]{4}/i.test(word);
}

const URLISH = /(:\/\/|@|^www\.|^#)/i;
/** Cell, key and paper names (A4, F5, C6) and a letter with a colon (C:). */
const LABEL = /^([A-Z]\d{1,3}|[A-Za-z]:)$/;
/** One word in single quotes: 'ok', 'fs'; (the quote key is ง). */
const QUOTED = /^'[^']+'[,;:]?$/;
const NUMBER = /^[+-]?\d+([.,:/-]\d+)*%?[,;:]?$/;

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
function splitEdges(s: string, th: ReadonlySet<string> | null = null): Split {
  const m = /^(["(]*)(.*?)([.!?")]*)$/s.exec(s)!;
  // A run made only of edge characters stays as it is.
  if (m[2] === '') return { lead: '', core: s, trail: '' };
  // , ; : are also Thai letters (ม ว ซ). They are punctuation when only the rest spells Thai words.
  const p = /^(.+?)([,;:]+)$/s.exec(m[2]);
  if (th && p && !th.has(enToThai(m[2])) && (th.has(enToThai(p[1])) || (dictCoverage(enToThai(m[2]), th) < 1 && dictCoverage(enToThai(p[1]), th) === 1))) {
    return { lead: m[1], core: p[1], trail: p[2] + m[3] };
  }
  return { lead: m[1], core: m[2], trail: m[3] };
}

/** True when the keys spell something Thai spelling order allows, and it is not a number, link or label. */
function couldBeThai(core: string): boolean {
  if (core.length < 2 || URLISH.test(core) || NUMBER.test(core) || LABEL.test(core)) return false;
  const th = enToThai(core);
  // Keys 2 and 3 type / and - on the Thai layout; inside a word they mean the
  // Latin reading (v2.0) was the intended one.
  return !/[^\u0E01-\u0E5B]/.test(th) && isValidThai(th);
}

/** Letter groups all look like English: "low-trust", "Cloudflare", "KR,Times". */
function looksLatin(core: string): boolean {
  const parts = core.match(/[A-Za-z]+/g) ?? [];
  return parts.some((p) => p.length > 1) && parts.every((p) => p.length === 1 || looksEnglish(p));
}

function decideEn(core: string, dict: Dictionaries): boolean {
  if (!couldBeThai(core) || isEnglishText(core, dict.en)) return false;
  // Without word lists, only a key that English never puts inside a word is proof of a slip.
  if (!dict.th) return /[A-Za-z]/.test(core) && (/.[;=,[\]\\]./.test(core) || /[a-z'][\d^{}|][a-z']/.test(core) || core.endsWith('['));
  const th = enToThai(core);
  // Two-letter Thai words cover almost any noise, so only longer words count as proof.
  if (dict.th.has(th)) return true;
  if (QUOTED.test(core)) return false;
  const cov = dictCoverage(th, dict.th);
  if (dictCoverage(th, dict.th, 3) >= 0.6) return cov === 1 || !looksEnglish(core);
  return !/^[A-Za-z]+$/.test(core) && (cov === 1 || (!looksLatin(core) && cov >= 0.6));
}

function decideTh(run: string, en: string, dict: Dictionaries): boolean {
  if (!/[A-Za-z]/.test(en)) return false;
  const core = splitEdges(en).core;
  if (core.length < 2) return false;
  const bare = run.replace(/^[^\u0E01-\u0E5B]+|[^\u0E01-\u0E5B]+$/g, '');
  if (dict.th?.has(bare)) return false;
  if (isEnglishWord(core, dict.en)) return true;
  // ม ว ซ are , ; : on the US keys (นาม reads "ok,"), so this needs the Thai list to protect real words.
  if (dict.th && /[,;:]$/.test(core) && isRealWord(core.slice(0, -1), dict.en)) return true;
  if (isValidThai(run)) return false;
  // The spelling order is broken: a typo in real Thai, or English on the Thai layout.
  const thai = normalizeThai(bare);
  return dict.th ? dictCoverage(thai, dict.th) < 0.6 : !isValidThai(thai);
}

// ---------- public API ----------

export function convert(text: string, mode: Mode = 'auto', dict: Dictionaries = EMPTY): Result {
  const segments: Segment[] = [];
  for (const run of tokenize(text)) {
    if (run.kind === 'space') {
      segments.push({ original: run.text, alt: run.text, applied: false, dir: null });
    } else if (run.kind === 'en') {
      const { lead, core, trail } = splitEdges(run.text, dict.th);
      if (mode === 'en-th') {
        segments.push({ original: run.text, alt: enToThai(run.text), applied: true, dir: 'en-th' });
      } else {
        const alt = lead + enToThai(core) + trail;
        const applied = mode === 'auto' && decideEn(core, dict);
        segments.push({ original: run.text, alt, applied, dir: alt === run.text ? null : 'en-th' });
      }
    } else {
      const alt = mode === 'th-en' ? thaiToEn(run.text, true) : readThaiRun(run.text, dict.en);
      const applied = mode === 'th-en' || (mode === 'auto' && decideTh(run.text, alt, dict));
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
    for (const s of same) if (!s.applied) s.applied = dir === 'en-th' ? leansThai(s, dict) : leansEnglish(s, dict);
  }
}

/** Weaker proof than decideEn: any Thai word, or keys that do not look like English. */
function leansThai(s: Segment, dict: Dictionaries): boolean {
  const core = splitEdges(s.original, dict.th).core;
  if (!/[A-Za-z]/.test(core) || !couldBeThai(core)) return false;
  // Two-letter codes such as "df" (กด) are in the English list but are not words.
  if (core.length === 2 ? isRealWord(core, dict.en) : isEnglishText(core, dict.en)) return false;
  const th = enToThai(core);
  return !dict.th || dict.th.has(th) || (!looksLatin(core) && dictCoverage(th, dict.th) >= 0.3);
}

/** Weaker proof than decideTh: a common English word even if it is also a Thai word (นพ = or),
 * a number (ๅถ = 15), or a plain English-looking word. */
function leansEnglish(s: Segment, dict: Dictionaries): boolean {
  const full = thaiToEn(s.original, true);
  if (NUMBER.test(full)) {
    s.alt = full;
    return true;
  }
  const core = splitEdges(s.alt).core;
  if (isRealWord(core, dict.en)) return true;
  if (!/^[A-Za-z]+(['-][A-Za-z]+)*[,;:]?$/.test(core) || !looksLatin(core)) return false;
  return !dict.th || dictCoverage(normalizeThai(s.original), dict.th) < 0.8;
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
