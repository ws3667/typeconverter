import { AI_BOTS } from './bots';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
}

const AI_RE = new RegExp(AI_BOTS.map((b) => b.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|'), 'i');

const ROBOTS = [
  '# This site must not be indexed or used for AI training.',
  '# Pages also send noindex (meta tag and X-Robots-Tag header).',
  ...AI_BOTS.flatMap((b) => [`User-agent: ${b}`, 'Disallow: /', '']),
  'User-agent: *',
  'Allow: /',
  '',
].join('\n');

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/robots.txt') {
      return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (AI_RE.test(req.headers.get('user-agent') ?? '')) {
      return new Response('AI crawlers are not allowed on this site.\n', {
        status: 403,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex, noai, noimageai' },
      });
    }
    const res = await env.ASSETS.fetch(req);
    // The single-page fallback answers a missing file with the page and a 200. Say 404 instead,
    // so no browser or service worker stores the page as a script or a word list.
    const isFile = /^\/(assets|dict)\//.test(url.pathname);
    if (isFile && (res.headers.get('content-type') ?? '').includes('text/html')) {
      return new Response('Not found\n', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, noai, noimageai' } });
    }
    return res;
  },
};
