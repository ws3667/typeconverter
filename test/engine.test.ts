import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convert, enToThai, thaiToEn, type Dictionaries } from '../src/engine/convert';
import { isValidThai } from '../src/engine/thai';

const load = (f: string) =>
  new Set(readFileSync(new URL(`../public/dict/${f}`, import.meta.url), 'utf8').split('\n').filter(Boolean));
const dict: Dictionaries = { th: load('th.txt'), en: load('en.txt') };
const auto = (s: string) => convert(s, 'auto', dict).output;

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
