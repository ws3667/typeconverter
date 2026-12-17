/**
 * Thai Kedmanee (TIS 820-2538, Windows KBDTH0) mapped by physical key
 * position onto US QWERTY. Each entry: [US base, US shift, Thai base, Thai shift].
 *
 * The grave key (`) is left out on purpose: on Thai Windows it switches the
 * input language, so it rarely produces a character.
 */
const KEDMANEE: ReadonlyArray<readonly [string, string, string, string]> = [
  ['1', '!', 'ๅ', '+'],
  ['2', '@', '/', '๑'],
  ['3', '#', '-', '๒'],
  ['4', '$', 'ภ', '๓'],
  ['5', '%', 'ถ', '๔'],
  ['6', '^', 'ุ', 'ู'],
  ['7', '&', 'ึ', '฿'],
  ['8', '*', 'ค', '๕'],
  ['9', '(', 'ต', '๖'],
  ['0', ')', 'จ', '๗'],
  ['-', '_', 'ข', '๘'],
  ['=', '+', 'ช', '๙'],
  ['q', 'Q', 'ๆ', '๐'],
  ['w', 'W', 'ไ', '"'],
  ['e', 'E', 'ำ', 'ฎ'],
  ['r', 'R', 'พ', 'ฑ'],
  ['t', 'T', 'ะ', 'ธ'],
  ['y', 'Y', 'ั', 'ํ'],
  ['u', 'U', 'ี', '๊'],
  ['i', 'I', 'ร', 'ณ'],
  ['o', 'O', 'น', 'ฯ'],
  ['p', 'P', 'ย', 'ญ'],
  ['[', '{', 'บ', 'ฐ'],
  [']', '}', 'ล', ','],
  ['\\', '|', 'ฃ', 'ฅ'],
  ['a', 'A', 'ฟ', 'ฤ'],
  ['s', 'S', 'ห', 'ฆ'],
  ['d', 'D', 'ก', 'ฏ'],
  ['f', 'F', 'ด', 'โ'],
  ['g', 'G', 'เ', 'ฌ'],
  ['h', 'H', '้', '็'],
  ['j', 'J', '่', '๋'],
  ['k', 'K', 'า', 'ษ'],
  ['l', 'L', 'ส', 'ศ'],
  [';', ':', 'ว', 'ซ'],
  ["'", '"', 'ง', '.'],
  ['z', 'Z', 'ผ', '('],
  ['x', 'X', 'ป', ')'],
  ['c', 'C', 'แ', 'ฉ'],
  ['v', 'V', 'อ', 'ฮ'],
  ['b', 'B', 'ิ', 'ฺ'],
  ['n', 'N', 'ื', '์'],
  ['m', 'M', 'ท', '?'],
  [',', '<', 'ม', 'ฒ'],
  ['.', '>', 'ใ', 'ฬ'],
  ['/', '?', 'ฝ', 'ฦ'],
];

export interface Layout {
  /** US character -> Thai character typed by the same key. */
  enToTh: ReadonlyMap<string, string>;
  /** Thai character -> US character typed by the same key. Only Thai code points. */
  thToEn: ReadonlyMap<string, string>;
}

function build(): Layout {
  const enToTh = new Map<string, string>();
  const thToEn = new Map<string, string>();
  for (const [enBase, enShift, thBase, thShift] of KEDMANEE) {
    enToTh.set(enBase, thBase);
    enToTh.set(enShift, thShift);
    // Reverse map only for Thai code points; ASCII produced by the Thai
    // shift layer (" , . ( ) ? + - /) is ambiguous and handled separately.
    if (isThaiChar(thBase)) thToEn.set(thBase, enBase);
    if (isThaiChar(thShift)) thToEn.set(thShift, enShift);
  }
  return { enToTh, thToEn };
}

/** ASCII characters the Thai layout produces, mapped back to the US key. */
export const THAI_LAYOUT_ASCII: ReadonlyMap<string, string> = new Map(
  KEDMANEE.flatMap(([enBase, enShift, thBase, thShift]) => {
    const out: [string, string][] = [];
    if (!isThaiChar(thBase)) out.push([thBase, enBase]);
    if (!isThaiChar(thShift)) out.push([thShift, enShift]);
    return out;
  }),
);

export function isThaiChar(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return c >= 0x0e01 && c <= 0x0e5b;
}

export const kedmanee: Layout = build();
