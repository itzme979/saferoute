import { describe, expect, it } from 'vitest';
import vercelJson from '../../vercel.json?raw';
import swJs from '../../public/sw.js?raw';
import { fullTitle, pageMeta, PUBLIC_PAGES } from './seo';

const prerendered = Object.entries(PUBLIC_PAGES).filter(([, m]) => m.prerender).map(([p]) => p);

describe('page titles', () => {
  it('names each page, and the home page by its tagline', () => {
    expect(fullTitle(pageMeta('/'))).toBe('SafeRoute: Know your route. Stay connected. Feel prepared.');
    expect(fullTitle(pageMeta('/about'))).toBe('About · SafeRoute');
    expect(fullTitle(pageMeta('/about/'))).toBe('About · SafeRoute');
    expect(fullTitle(pageMeta('/plan'))).toBe('Plan a Journey · SafeRoute');
    expect(fullTitle(pageMeta('/s/0b1c'))).toBe('Shared journey · SafeRoute');
    expect(fullTitle(pageMeta('/nowhere'))).toBe('Page not found · SafeRoute');
  });

  it('gives every indexable page a description', () => {
    for (const [path, meta] of Object.entries(PUBLIC_PAGES)) {
      if (meta.indexable) expect(meta.description, path).toBeTruthy();
    }
  });
});

describe('pre-rendered pages stay in step', () => {
  const others = prerendered.filter((p) => p !== '/').map((p) => p.slice(1)).sort();

  it('vercel.json rewrites exactly the pre-rendered pages', () => {
    const rule = JSON.parse(vercelJson).rewrites[0];
    const names = /\(([^)]+)\)/.exec(rule.source)![1].split('|').sort();
    expect(rule.destination).toBe('/_pages/:page.html');
    expect(names).toEqual(others);
  });

  it('the service worker caches exactly the pre-rendered pages', () => {
    const list = /const PRERENDERED = new Set\((\[[^\]]+\])\)/.exec(swJs)![1];
    expect((JSON.parse(list.replace(/'/g, '"')) as string[]).sort()).toEqual([...prerendered].sort());
  });
});
