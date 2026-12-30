import './styles.css';
import { convert, summarize, type Dictionaries, type Mode, type Result } from './engine/convert';

// ---------- strings ----------
type Lang = 'th' | 'en';
const STRINGS = {
  th: {
    skip: 'ข้ามไปที่ช่องพิมพ์',
    tagline: 'แก้ข้อความที่พิมพ์ผิดภาษา ในคลิกเดียว',
    theme: 'สลับธีมสว่าง/มืด',
    modeGroup: 'ทิศทางการแปลง',
    modeAuto: 'อัตโนมัติ',
    layoutNote: 'แป้นเกษมณี',
    inputLabel: 'ข้อความที่พิมพ์ผิด',
    inputPlaceholder: 'วางหรือพิมพ์ที่นี่ เช่น l;ylfu',
    clearHint: 'Esc ล้าง',
    clear: 'ล้าง',
    swap: 'ใช้ผลลัพธ์เป็นต้นฉบับ',
    outputLabel: 'ผลลัพธ์',
    emptyTitle: 'ลองตัวอย่าง',
    copy: 'คัดลอก',
    tip: 'คลิกคำที่ไฮไลต์เพื่อสลับกลับเป็นแบบเดิม',
    how1t: 'พิมพ์ผิดภาษา? ไม่ต้องพิมพ์ใหม่',
    how1: 'ลืมกดเปลี่ยนภาษาแล้วได้ <code>l;ylfu</code> แทน <code>สวัสดี</code>? วางลงไป เราดูจากตำแหน่งปุ่มบนแป้นพิมพ์แล้วแปลงกลับให้',
    how2t: 'รู้เองว่าคำไหนผิด',
    how2: 'โหมดอัตโนมัติเช็กกฎการเขียนภาษาไทยและพจนานุกรม จึงแก้เฉพาะคำที่ผิด คำที่ถูกอยู่แล้ว ลิงก์ และตัวเลขจะไม่ถูกแตะ',
    how3t: 'ข้อความอยู่ในเครื่องคุณ',
    how3: 'ทุกอย่างทำงานในเบราว์เซอร์ ไม่ส่งข้อความไปที่ไหน และใช้งานออฟไลน์ได้ แอปสำหรับ Mac และ Windows ที่แก้ได้ทุกโปรแกรมด้วยปุ่มลัดกำลังจะมา',
    footer: 'ทำงานในเครื่อง ไม่เก็บข้อมูล',
    langBtn: 'EN',
    langLabel: 'Switch to English',
    fixed: (n: number) => `แก้ ${n} คำ`,
    looksRight: 'ดูถูกต้องแล้ว ไม่ต้องแก้',
    noChange: 'ไม่มีคำที่ถูกเปลี่ยน',
    dirEnTh: 'EN → ไทย',
    dirThEn: 'ไทย → EN',
    dirMixed: 'ทั้งสองทาง',
    copied: 'คัดลอกแล้ว',
    copyFailed: 'คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C',
    flipTo: (s: string) => `สลับเป็น “${s}”`,
  },
  en: {
    skip: 'Skip to input',
    tagline: 'Fix text typed on the wrong keyboard, in one click',
    theme: 'Toggle light/dark theme',
    modeGroup: 'Conversion direction',
    modeAuto: 'Auto',
    layoutNote: 'Kedmanee layout',
    inputLabel: 'Mistyped text',
    inputPlaceholder: 'Paste or type here, e.g. l;ylfu',
    clearHint: 'Esc to clear',
    clear: 'Clear',
    swap: 'Use result as input',
    outputLabel: 'Result',
    emptyTitle: 'Try an example',
    copy: 'Copy',
    tip: 'Click a highlighted word to switch it back',
    how1t: 'Wrong language? Don’t retype it',
    how1: 'Forgot to switch and got <code>l;ylfu</code> instead of <code>สวัสดี</code>? Paste it here. We read which keys you pressed and type them on the right layout.',
    how2t: 'It knows which words are wrong',
    how2: 'Auto mode checks Thai spelling rules and a dictionary, so it fixes only the mistyped words. Correct words, links and numbers stay as they are.',
    how3t: 'Your text stays on your device',
    how3: 'Everything runs in your browser. Nothing is sent anywhere, and it works offline. A Mac and Windows app that fixes text in any program with one shortcut is coming.',
    footer: 'Runs locally. Stores nothing.',
    langBtn: 'ไทย',
    langLabel: 'เปลี่ยนเป็นภาษาไทย',
    fixed: (n: number) => `Fixed ${n} word${n === 1 ? '' : 's'}`,
    looksRight: 'Looks right already',
    noChange: 'No words changed',
    dirEnTh: 'EN → Thai',
    dirThEn: 'Thai → EN',
    dirMixed: 'both ways',
    copied: 'Copied',
    copyFailed: 'Couldn’t copy. Select the text and press Ctrl+C.',
    flipTo: (s: string) => `Switch to “${s}”`,
  },
} as const;

// ---------- elements ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>('input');
const output = $<HTMLDivElement>('output');
const empty = $<HTMLDivElement>('empty');
const status = $<HTMLSpanElement>('status');
const copyBtn = $<HTMLButtonElement>('copy');
const toast = $<HTMLDivElement>('toast');
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
$('copy-kbd').textContent = isMac ? '⌘↵' : 'Ctrl↵';

// ---------- state ----------
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(`tc.${k}`);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(`tc.${k}`, v);
    } catch {
      /* private mode */
    }
  },
};

// Saved values can be stale or edited by hand, so anything unknown falls back to the default.
const savedMode = store.get('mode');
let lang: Lang = store.get('lang') === 'en' ? 'en' : 'th';
let mode: Mode = savedMode === 'en-th' || savedMode === 'th-en' ? savedMode : 'auto';
let dict: Dictionaries = { th: null, en: null };
let result: Result | null = null;
/** How many words the converter itself changed, before the user's own flips. */
let found = 0;
// The user's flips: segment index -> applied. Tokenising does not depend on the word lists,
// so an index still means the same word after they load.
const choices = new Map<number, boolean>();
let choicesFor = '';

// ---------- dictionaries (lazy, ~300 KB gzipped) ----------
async function loadList(name: string): Promise<Set<string>> {
  const res = await fetch(`/dict/${name}`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return new Set((await res.text()).split('\n').filter(Boolean));
}
Promise.all([loadList('th.txt'), loadList('en.txt')])
  .then(([th, en]) => {
    dict = { th, en };
    run();
  })
  .catch(() => {
    /* Rules-only mode still works without the word lists. */
  });

// ---------- rendering ----------
function t() {
  return STRINGS[lang];
}

function applyLang() {
  const s = t();
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const v = s[el.dataset.i18n as keyof typeof s];
    if (typeof v === 'string') el.innerHTML = v;
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((el) => {
    const v = s[el.dataset.i18nLabel as keyof typeof s];
    if (typeof v === 'string') {
      el.setAttribute('aria-label', v);
      if (el.hasAttribute('title')) el.title = v;
    }
  });
  document.querySelectorAll<HTMLTextAreaElement>('[data-i18n-placeholder]').forEach((el) => {
    const v = s[el.dataset.i18nPlaceholder as keyof typeof s];
    if (typeof v === 'string') el.placeholder = v;
  });
  const langBtn = $<HTMLButtonElement>('lang');
  langBtn.textContent = s.langBtn;
  langBtn.setAttribute('aria-label', s.langLabel);
  langBtn.title = s.langLabel;
  render();
}

function render() {
  const s = t();
  const focused = output.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.i : undefined;
  output.textContent = '';
  const has = !!result && input.value.length > 0;
  empty.hidden = has;
  copyBtn.disabled = !has;
  if (!result || !has) {
    status.textContent = '';
    status.className = 'status';
    return;
  }
  const frag = document.createDocumentFragment();
  result.segments.forEach((seg, i) => {
    if (seg.dir === null) {
      frag.append(seg.original);
      return;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `w ${seg.applied ? 'on' : 'off'}`;
    b.dataset.i = String(i);
    b.textContent = seg.applied ? seg.alt : seg.original;
    const other = seg.applied ? seg.original : seg.alt;
    b.title = s.flipTo(other);
    b.setAttribute('aria-label', `${b.textContent}. ${s.flipTo(other)}`);
    b.setAttribute('aria-pressed', String(seg.applied));
    frag.append(b);
  });
  output.append(frag);
  if (focused !== undefined) focusWord(focused);

  const n = result.changedCount;
  if (n === 0) {
    status.textContent = mode === 'auto' && found === 0 ? s.looksRight : s.noChange;
    status.className = 'status';
  } else {
    const dir = result.direction === 'en-th' ? s.dirEnTh : result.direction === 'th-en' ? s.dirThEn : s.dirMixed;
    status.textContent = `${s.fixed(n)} · ${dir}`;
    status.className = 'status ok';
  }
}

function focusWord(i: string) {
  output.querySelector<HTMLButtonElement>(`button.w[data-i="${i}"]`)?.focus();
}

function run() {
  // Flips belong to one text in one mode; a reconversion of the same pair keeps them.
  const key = `${mode}\n${input.value}`;
  if (key !== choicesFor) choices.clear();
  choicesFor = key;
  result = input.value ? convert(input.value, mode, dict) : null;
  if (result) {
    found = result.changedCount;
    for (const [i, applied] of choices) {
      const seg = result.segments[i];
      seg.applied = applied && seg.alt !== seg.original;
    }
    result = summarize(result.segments);
  }
  render();
}

/** Marks the chosen mode. Only it is a tab stop; arrow keys reach the others. */
function showMode() {
  modeButtons.forEach((b) => {
    const on = b.dataset.mode === mode;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
}

function setMode(m: Mode) {
  mode = m;
  store.set('mode', m);
  showMode();
  run();
}

let toastTimer = 0;
function showToast(msg: string) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1400);
}

async function copy() {
  if (!result || !input.value) return;
  try {
    await navigator.clipboard.writeText(result.output);
    showToast(t().copied);
  } catch {
    showToast(t().copyFailed);
  }
}

// ---------- events ----------
input.addEventListener('input', run);

output.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.w');
  if (!b || !result) return;
  // Dragging to select text also ends in a click; that is not a flip. Keyboard clicks have detail 0.
  const selection = getSelection();
  if (e.detail > 0 && selection && !selection.isCollapsed && selection.containsNode(output, true)) return;
  const i = b.dataset.i!;
  const seg = result.segments[Number(i)];
  seg.applied = !seg.applied;
  choices.set(Number(i), seg.applied);
  result = summarize(result.segments);
  render();
  // Safari does not focus a clicked button by itself.
  focusWord(i);
});

modeButtons.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as Mode)));
// Arrow keys move between radio options.
$('input').closest('main')!.querySelector('.seg')!.addEventListener('keydown', (e) => {
  const ke = e as KeyboardEvent;
  const step = ke.key === 'ArrowRight' || ke.key === 'ArrowDown' ? 1 : ke.key === 'ArrowLeft' || ke.key === 'ArrowUp' ? -1 : 0;
  // With a modifier held, arrows belong to the browser (back, scroll to top).
  if (!step || ke.altKey || ke.ctrlKey || ke.metaKey) return;
  const i = modeButtons.findIndex((b) => b.dataset.mode === mode);
  const next = modeButtons[(i + step + modeButtons.length) % modeButtons.length];
  setMode(next.dataset.mode as Mode);
  next.focus();
  e.preventDefault();
});

copyBtn.addEventListener('click', copy);

$('clear').addEventListener('click', () => {
  input.value = '';
  run();
  input.focus();
});

$('swap').addEventListener('click', () => {
  if (!result) return;
  input.value = result.output;
  run();
  input.focus();
});

document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach((b) =>
  b.addEventListener('click', () => {
    input.value = b.dataset.example!;
    run();
    input.focus();
  }),
);

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    copy();
  } else if (e.key === 'Escape' && document.activeElement === input && input.value) {
    input.value = '';
    run();
  }
});

$('lang').addEventListener('click', () => {
  lang = lang === 'th' ? 'en' : 'th';
  store.set('lang', lang);
  applyLang();
});

$('theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark =
    root.dataset.theme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'light' : 'dark';
  store.set('theme', root.dataset.theme);
});

// ---------- start ----------
// The copyright line at the bottom shows the current year.
$('year').textContent = String(new Date().getFullYear());
showMode();
applyLang();
run();
input.focus();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
