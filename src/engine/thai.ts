/**
 * Cheap checks that tell real Thai from keyboard noise.
 *
 * Thai writing has strict ordering: vowels above/below and tone marks must
 * sit on a consonant, leading vowels (เ แ โ ใ ไ) must be followed by one, and
 * ะ า ำ can never start a word. Text typed on the wrong layout breaks these
 * rules almost every time ("hello" -> "้ำสสน" starts with a tone mark).
 */

type Cls =
  | 'cons'
  | 'lead'
  | 'follow'
  | 'above'
  | 'below'
  | 'tone'
  | 'karan'
  | 'repeat'
  | 'other';

function cls(ch: string): Cls {
  const c = ch.codePointAt(0)!;
  if (c >= 0x0e01 && c <= 0x0e2e) return 'cons';
  if (c >= 0x0e40 && c <= 0x0e44) return 'lead';
  if (c === 0x0e30 || c === 0x0e32 || c === 0x0e33 || c === 0x0e45) return 'follow';
  if (c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e37) || c === 0x0e47) return 'above';
  if (c >= 0x0e38 && c <= 0x0e3a) return 'below';
  if (c >= 0x0e48 && c <= 0x0e4b) return 'tone';
  if (c >= 0x0e4c && c <= 0x0e4e) return 'karan';
  if (c === 0x0e46) return 'repeat';
  return 'other';
}

/** Characters that exist on the layout but almost never appear in real text. */
const RARE = new Set([...'ฃฅฦฺํ๎๏๚๛']);

/** True when every Thai segment of `s` follows Thai ordering rules. */
export function isValidThai(s: string): boolean {
  let prev: Cls | null = null;
  let prevCh = '';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x0e01 || c > 0x0e5b) {
      // Non-Thai character ends a segment; a dangling leading vowel is invalid.
      if (prev === 'lead') return false;
      prev = null;
      prevCh = '';
      continue;
    }
    if (RARE.has(ch)) return false;
    const k = cls(ch);
    switch (k) {
      case 'cons':
        break;
      case 'lead':
        if (prev === 'lead') return false;
        break;
      case 'above':
      case 'below':
        if (prev !== 'cons') return false;
        break;
      case 'tone':
        if (prev !== 'cons' && prev !== 'below' && !(prev === 'above' && prevCh !== '็')) return false;
        break;
      case 'karan':
        if (prev !== 'cons' && prev !== 'above' && prev !== 'below') return false;
        break;
      case 'follow':
        if (ch === 'ๅ') {
          if (prevCh !== 'ฤ') return false; // only in ฤๅ
        } else if (ch === 'ะ') {
          if (prev !== 'cons' && prev !== 'tone' && prevCh !== 'า') return false;
        } else if (prev !== 'cons' && prev !== 'tone') return false;
        break;
      case 'repeat':
        // ๆ may stand alone: the standard spelling puts a space before it.
        if (prev === 'lead') return false;
        break;
      case 'other':
        // Thai digits, ฯ, ฿: fine on their own, but not straight after a leading vowel.
        if (prev === 'lead') return false;
        break;
    }
    prev = k;
    prevCh = ch;
  }
  return prev !== 'lead';
}

/** Undo spelling-order slips that readers do not notice: split ำ, เเ for แ, a tone
 * mark typed before its vowel, doubled marks, and stretched vowels (จ้าาา). */
export function normalizeThai(s: string): string {
  return s
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/เเ/g, 'แ')
    .replace(/([ะาำัิ-ฺ็-์])\1+/g, '$1')
    .replace(/ํ([่-๋]?)า/g, '$1ำ')
    .replace(/([่-๋])([ัิ-ฺ็])/g, '$2$1')
    .replace(/([ำา])([่-๋])/g, '$2$1');
}

/** Share of a Thai string that a dictionary can cover with whole words (0..1).
 * Words shorter than `minLen` do not count. */
export function dictCoverage(s: string, dict: ReadonlySet<string> | null, minLen = 2, maxLen = 20): number {
  if (!dict || s.length === 0) return 0;
  const n = s.length;
  const best = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    best[i] = best[i - 1]; // character i-1 left uncovered
    for (let len = minLen; len <= Math.min(maxLen, i); len++) {
      if (dict.has(s.slice(i - len, i))) best[i] = Math.max(best[i], best[i - len] + len);
    }
  }
  return best[n] / n;
}
