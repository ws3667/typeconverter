import { describe, expect, it } from 'vitest';
import worker from '../worker/index';

const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
const script = () => new Response('x', { headers: { 'content-type': 'text/javascript' } });
const get = (path: string, asset: () => Response, ua = 'Mozilla/5.0') =>
  worker.fetch(new Request(`https://example.test${path}`, { headers: { 'user-agent': ua } }), {
    ASSETS: { fetch: async () => asset() },
  });

describe('worker', () => {
  it.each(['/assets/gone.js', '/dict/gone.txt'])('answers 404 when %s falls back to the page', async (path) => {
    const res = await get(path, page);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('passes real files and pages through', async () => {
    expect((await get('/assets/app.js', script)).status).toBe(200);
    expect((await get('/', page)).status).toBe(200);
  });
  it('refuses AI crawlers but lets them read robots.txt', async () => {
    expect((await get('/', page, 'GPTBot/1.0')).status).toBe(403);
    expect(await (await get('/robots.txt', page, 'GPTBot/1.0')).text()).toContain('User-agent: GPTBot');
  });
});
