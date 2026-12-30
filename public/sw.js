// Offline support: cache the app shell, word lists and fonts as they are used.
const CACHE = 'tc-v3';
const SHELL = ['/manifest.webmanifest', '/icon.svg', '/dict/th.txt', '/dict/en.txt'];

// Files are saved and requested with different headers, so ignore Vary when looking them up.
const MATCH = { ignoreVary: true };

/** The single-page fallback answers a missing file with the page and a 200, so a file is only good if it is not HTML. */
const isPage = (res) => (res.headers.get('content-type') ?? '').includes('text/html');
const isFile = (res) => res.ok && !isPage(res);

/** Save a file straight from the server: the browser's own cache may still hold yesterday's copy. */
async function saveFile(cache, path) {
  const res = await fetch(new Request(path, { cache: 'reload' }));
  if (!isFile(res)) throw new Error(`${path}: ${res.status}`);
  await cache.put(path, res);
}

/** Save a page for offline use. Its hashed JS and CSS are saved first, so the
 * stored page never points at files that are missing from the cache. */
async function savePage(res) {
  if (!res.ok || !isPage(res)) return;
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const assets = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
  for (const path of assets) if (!(await cache.match(path, MATCH))) await saveFile(cache, path);
  await cache.put('/', res);
}

async function install() {
  const cache = await caches.open(CACHE);
  await Promise.all(SHELL.map((path) => saveFile(cache, path)));
  const page = await fetch('/');
  if (!page.ok) throw new Error(`page: ${page.status}`);
  await savePage(page);
  await self.skipWaiting();
}

self.addEventListener('install', (e) => {
  e.waitUntil(install());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !isFont) return;

  // Pages: network first so new deploys show up; fall back to cache offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(async (res) => {
          // A server error is no better than being offline.
          if (res.status >= 500) return (await caches.match('/', MATCH)) ?? res;
          // Clone now: once the page starts reading the response it is too late.
          e.waitUntil(savePage(res.clone()).catch(() => {}));
          return res;
        })
        .catch(() => caches.match('/', MATCH)),
    );
    return;
  }
  // Everything else (hashed assets, word lists, fonts): cache first.
  e.respondWith(
    caches.match(req, MATCH).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (isFile(res)) {
            const copy = res.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
          }
          return res;
        }),
    ),
  );
});
