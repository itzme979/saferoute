/**
 * Runs after `vite build` and `vite build --ssr src/entry-prerender.tsx`.
 *
 *  - dist/index.html (the empty app shell) is moved to dist/app.html, which
 *    vercel.json serves for every app route.
 *  - Each public page in src/lib/seo.ts marked `prerender` is rendered to
 *    static HTML with its own title, description, canonical URL and share
 *    tags: "/" becomes dist/index.html, others dist/_pages/<name>.html.
 *  - dist/sitemap.xml and dist/robots.txt are written for SITE_URL.
 *
 * SITE_URL comes from VITE_SITE_URL, falling back to the live Vercel address.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const ssrDir = join(root, 'dist-ssr');

// Browser storage is not available at build time; the app only reads it.
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
};
globalThis.localStorage ??= memoryStorage();
globalThis.sessionStorage ??= memoryStorage();

const mod = await import(pathToFileURL(join(ssrDir, 'entry-prerender.js')).href);
const { render, PUBLIC_PAGES, fullTitle, DEFAULT_DESCRIPTION, DEFAULT_SITE_URL } = mod;
const SITE_URL = (process.env.VITE_SITE_URL || DEFAULT_SITE_URL).trim().replace(/\/+$/, '');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

renameSync(join(dist, 'index.html'), join(dist, 'app.html'));
const shell = readFileSync(join(dist, 'app.html'), 'utf8');

/** Replaces one tag's attribute value in the <head>, failing loudly if the tag is missing. */
function setAttr(html, pattern, value) {
  if (!pattern.test(html)) throw new Error(`prerender: ${pattern} not found in index.html`);
  return html.replace(pattern, (_m, before, _old, after) => `${before}${esc(value)}${after}`);
}

function headFor(html, path, meta) {
  const title = fullTitle(meta);
  const description = meta.description ?? DEFAULT_DESCRIPTION;
  const url = SITE_URL + (path === '/' ? '/' : path);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setAttr(html, /(<meta name="description" content=")([^"]*)(")/, description);
  html = setAttr(html, /(<meta property="og:title" content=")([^"]*)(")/, title);
  html = setAttr(html, /(<meta property="og:description" content=")([^"]*)(")/, description);
  html = setAttr(html, /(<meta property="og:url" content=")([^"]*)(")/, url);
  html = setAttr(html, /(<meta property="og:image" content=")([^"]*)(")/, `${SITE_URL}/og-image.png`);
  html = setAttr(html, /(<link rel="canonical" href=")([^"]*)(")/, url);
  return html;
}

// The app shell keeps general tags, pointed at this site.
writeFileSync(join(dist, 'app.html'), headFor(shell, '/', PUBLIC_PAGES['/']));

rmSync(join(dist, '_pages'), { recursive: true, force: true });
mkdirSync(join(dist, '_pages'));
const written = [];
for (const [path, meta] of Object.entries(PUBLIC_PAGES)) {
  if (!meta.prerender) continue;
  const body = await render(path);
  if (!body || body.length < 500) throw new Error(`prerender: ${path} rendered almost nothing`);
  const html = headFor(shell, path, meta).replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  const file = path === '/' ? join(dist, 'index.html') : join(dist, '_pages', `${path.slice(1)}.html`);
  writeFileSync(file, html);
  written.push(`${path} -> ${file.slice(dist.length + 1)} (${(html.length / 1024).toFixed(1)} kB)`);
}

const today = new Date().toISOString().slice(0, 10);
const urls = Object.entries(PUBLIC_PAGES).filter(([, m]) => m.indexable).map(([p]) =>
  `  <url><loc>${esc(SITE_URL + p)}</loc><lastmod>${today}</lastmod></url>`);
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

// Shared-journey and invitation links carry private tokens: they are also sent
// with "X-Robots-Tag: noindex" (vercel.json), which crawlers must be allowed to see.
writeFileSync(join(dist, 'robots.txt'), [
  'User-agent: *',
  'Allow: /',
  'Disallow: /api/',
  'Disallow: /_pages/',
  'Disallow: /dashboard', 'Disallow: /plan', 'Disallow: /journey', 'Disallow: /circle', 'Disallow: /community',
  'Disallow: /settings', 'Disallow: /history', 'Disallow: /sos', 'Disallow: /moderation', 'Disallow: /onboarding',
  'Disallow: /reset-password', 'Disallow: /verify-email',
  '',
  `Sitemap: ${SITE_URL}/sitemap.xml`,
  '',
].join('\n'));

rmSync(ssrDir, { recursive: true, force: true });
console.log(`Pre-rendered ${written.length} pages for ${SITE_URL}:\n  ${written.join('\n  ')}`);
process.exit(0); // the Supabase client can leave timers running
