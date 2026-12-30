import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convert, enToThai, thaiToEn, type Dictionaries } from '../src/engine/convert';
import { isValidThai } from '../src/engine/thai';

const load = (f: string) =>
  new Set(readFileSync(new URL(`../public/dict/${f}`, import.meta.url), 'utf8').split('\n').filter(Boolean));
const dict: Dictionaries = { th: load('th.txt'), en: load('en.txt') };
const auto = (s: string) => convert(s, 'auto', dict).output;
/** Without the word lists, as in the first moment after the page opens. */
const rules = (s: string) => convert(s, 'auto').output;

describe('key mapping', () => {
  it('maps English keys to Kedmanee', () => {
    expect(enToThai('l;ylfu')).toBe('สวัสดี');
    expect(enToThai('hello')).toBe('้ำสสน');
  });
  it('round-trips every Thai character on the layout', () => {
    const all = enToThai('1234567890-=qwertyuiop[]\\asdfghjkl;\'zxcvbnm,./');
    expect(thaiToEn(all).length).toBeGreaterThan(0);
    expect(thaiToEn('สวัสดี')).toBe('l;ylfu');
    expect(thaiToEn('้ำสสน')).toBe('hello');
  });
  it('maps layout punctuation only between Thai characters', () => {
    // "w,j" typed on the Thai layout is "ไม่"; shift-' (.) inside a word is "
    expect(thaiToEn('ฉ.ฉ')).toBe('C"C');
    expect(thaiToEn('ฉ.')).toBe('C.');
  });
});

describe('Thai validity', () => {
  it.each(['สวัสดี', 'ไทย', 'กิน', 'เกาะ', 'ปั้น', 'กี่', 'จันทร์', 'น้ำ', 'ครับ', 'เด็กๆ', 'ฯลฯ', 'ฤๅ'])('accepts %s', (w) => {
    expect(isValidThai(w)).toBe(true);
  });
  it.each(['้ำสสน', 'ำกด', 'เ', 'ัก', 'กั้้', 'ฃฃ', 'กๅ'])('rejects %s', (w) => {
    expect(isValidThai(w)).toBe(false);
  });
});

describe('auto mode', () => {
  it.each([
    ['l;ylfu', 'สวัสดี'],
    ['wmp', 'ไทย'],
    ['dbo', 'กิน'],
    ['8iy[', 'ครับ'],
    ['-v[86I', 'ขอบคุณ'],
    ['l;ylfu8iy[', 'สวัสดีครับ'],
  ])('fixes Thai typed on English layout: %s', (input, expected) => {
    expect(auto(input)).toBe(expected);
  });

  it.each([
    ['้ำสสน', 'hello'],
    ['้ำสสน ไนพสก', 'hello world'],
  ])('fixes English typed on Thai layout: %s', (input, expected) => {
    expect(auto(input)).toBe(expected);
  });

  it.each([
    'hello world',
    'The quick brown fox',
    'สวัสดีครับ วันนี้อากาศดี',
    'I bought an iPhone รุ่นใหม่',
    'Call me at 081-234-5678',
    'https://example.com/a?b=1',
    'me@example.com',
    'Witchakorn',
    "don't stop",
    'API v2.0',
  ])('leaves correct text alone: %s', (input) => {
    expect(auto(input)).toBe(input);
  });

  it('keeps sentence punctuation at the end of a fixed word', () => {
    expect(auto('l;ylfu!')).toBe('สวัสดี!');
  });

  it('fixes both directions in one pass', () => {
    const r = convert('l;ylfu ้ำสสน', 'auto', dict);
    expect(r.output).toBe('สวัสดี hello');
    expect(r.direction).toBe('mixed');
  });

  it('keeps whitespace and new lines', () => {
    expect(auto('l;ylfu\n\twmp')).toBe('สวัสดี\n\tไทย');
  });

  it('works before the dictionaries load', () => {
    expect(convert('l;ylfu', 'auto').output).toBe('สวัสดี');
    expect(convert('้ำสสน', 'auto').output).toBe('hello');
    expect(convert('hello', 'auto').output).toBe('hello');
  });
});

describe('forced modes', () => {
  it('converts everything in the chosen direction', () => {
    expect(convert('hello', 'en-th', dict).output).toBe('้ำสสน');
    expect(convert('สวัสดี', 'th-en', dict).output).toBe('l;ylfu');
  });
  it('does not touch the other script', () => {
    expect(convert('hello สวัสดี', 'en-th', dict).output).toBe('้ำสสน สวัสดี');
  });
});

describe('correct English is left alone', () => {
  it.each(['Enter your password, then log in', 'code, cookies, and info', 'Tip: view file: size', 'follow-up', 'and/or', 'real-time',
    "couldn't", "Couldn't", "shouldn't", "wouldn't", "wasn't", 'deploy', 'await', 'override', 'readable', 'removes', 'restart', 'TypeScript', 'Cloudflare', 'git', 'csv', 'aws', 'sudo', 'vscode', 'rust', 'Siriporn', 'Somsak', 'Silom',
    '5, 8, 9', '1, 2, 3', 'A4', 'F5', 'a[0]', '<div>', 'ok, see you'])('%s', (s) => expect(auto(s)).toBe(s));
});
describe('correct or slightly misspelled Thai is left alone', () => {
  it.each(['เด็ก ๆ ชอบเล่น', 'ๆ', '(ๆ)', 'นํ้า', 'สําหรับการทดสอบ', 'เเมว', 'เเละ', 'ก่ีคน', 'กี่่', 'นำ้', 'ดื่มนำ้เยอะๆ', 'จ้าาา', 'ค่าาา', 'ไม่นะะะ', 'ฉันกินขา้วแล้ว', 'ที่่บ้าน', 'เด็ก\u200bๆ', 'ไม้โท ้'])('%s', (s) => expect(auto(s)).toBe(s));
});
describe('Thai words next to punctuation', () => {
  it.each(['ทำ?', '"ทำ"', '(ทำ)', 'ทำ!', 'หา?', 'ไป!', '(นา)', 'ก)'])('%s', (s) => expect(auto(s)).toBe(s));
});
describe('rules only, before the word lists load', () => {
  it.each(['--', '==', 'C++', 'a/b', '555+', 'css', 'pdf', 'password, code, info', "it's", 'follow-up', '&&', '=>', ':D', 'T-shirt', 'สวัสดีครับ', 'เด็ก ๆ', 'นํ้า', 'นาม', 'นาว', 'ฟืม', 'เนม'])('%s', (s) => expect(rules(s)).toBe(s));
  it.each([['l;ylfu', 'สวัสดี'], ['8iy[', 'ครับ'], ['้ำสสน', 'hello'], ['vp^jwso', 'อยู่ไหน']])('still fixes %s', (a, b) => expect(rules(a)).toBe(b));
});
describe('keys that type ASCII on the Thai layout', () => {
  it.each([['"้ฟะ ะรทำ', 'What time'], ['?ั ืฟทำ', 'My name'], ['"รืกนไห', 'Windows'], ['?นืกฟั', 'Monday'], ['"้ฟะ?', 'What?']])('auto %s', (a, b) => expect(auto(a)).toBe(b));
  it.each([['ฟะ?', 'at?'], ['ดนพ?', 'for?']])('does not read a closing ? as a capital M: %s', (a, b) => expect(auto(a)).toBe(b));
  it.each(['What My We', 'Hello, World!', 'MP3 v2', '(hello) "ok"'])('forced round trip %s', (s) => expect(convert(convert(s, 'en-th', dict).output, 'th-en', dict).output).toBe(s));
});
describe('punctuation after a fixed word', () => {
  it.each([['l;ylfu, 8iy[', 'สวัสดี, ครับ'], ['l;ylfu: 8iy[', 'สวัสดี: ครับ'], ['5k,', 'ถาม'], ['ws,', 'ไหม'], ['z,', 'ผม'], ['mv\'', 'ทอง']])('%s', (a, b) => expect(auto(a)).toBe(b));
});
describe('context from the surrounding words', () => {
  const T = 'l;ylfu8iy[ -v[86I,kd8iy[ wxmujwso ', t = 'สวัสดีครับ ขอบคุณมากครับ ไปที่ไหน ';
  it.each(['v2.0', 'x-ray', 'Lazada', '4x4', '--', '5G'])('does not drag in %s', (s) => expect(auto(T + s)).toBe(t + s));
  it.each(['ณัฐพงษ์', 'ก.', '๑๒๓Q', 'เด็ก ๆ'])('does not drag in %s', (s) => expect(auto('้ำสสน ไนพสก ้ำสสน ' + s)).toBe('hello world hello ' + s));
  it('fixes short English words that are also Thai words', () => expect(auto('ฤกก ฟ ืฟทำ นพ สฟิำส ดนพ ันีพ ยพนดรสำ')).toBe('Add a name or label for your profile'));
});
describe('mistyped words that must still be fixed', () => {
  it.each([['wxmujwso', 'ไปที่ไหน'], ['0twx', 'จะไป'], ['wxf^', 'ไปดู'], ['i5', 'รถ'], ["57'", 'ถึง'], ['div[', 'กรอบ'], ['wmp', 'ไทย'], ['rihv,grpN', 'พร้อมเพย์'], ['ยฟหหไนพก', 'password'], ['ืยท รืหะฟสส', 'npm install']])('%s', (a, b) => expect(auto(a)).toBe(b));
  it('converting twice changes nothing more', () => { for (const s of ['. ไรสส ฟสหน ีืรืหะฟสส ะ้รห ฟยยซ, นะ้ำพ', 'l;ylfu, hello']) expect(auto(auto(s))).toBe(auto(s)); });
});

describe('cases found in review', () => {
  it.each(["'ok'", "import fs from 'fs';", "Set the value to 'ok' now", "'f'", 'c: 3'])('leaves quoted words and labels alone: %s', (input) => {
    expect(auto(input)).toBe(input);
  });
  it('still fixes a Thai word that starts and ends with the quote key', () => {
    expect(auto("''")).toBe('งง');
  });
  it('reads a lone leading quote as W', () => {
    expect(auto('"รแ้ฟร')).toBe('Wichai');
    expect(auto('"้ำสสน ไนพสก"')).toBe('"hello world"');
  });
  it.each(['auto', 'en-th', 'th-en'] as const)('segments always join back to the input: %s', (mode) => {
    const text = 'l;ylfu, "้ฟะ? เด็ก ๆ iPhoneรุ่นใหม่\n\t(ทำ) \'ok\' \u200bนํ้า 5, a:b';
    for (const d of [dict, undefined]) {
      expect(convert(text, mode, d).segments.map((s) => s.original).join('')).toBe(text);
    }
  });
});
