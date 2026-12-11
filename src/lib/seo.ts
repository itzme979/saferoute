/**
 * Page titles and descriptions, shared by the running app (<PageMeta />) and
 * the build-time pre-renderer (scripts/prerender.mjs), so search engines and
 * link previews see the same text as people do.
 */

export const SITE_NAME = 'SafeRoute';
export const DEFAULT_SITE_URL = 'https://saferoute-inky-mu.vercel.app';
export const DEFAULT_DESCRIPTION =
  'Compare walking, transit, bike and car routes by street lighting, stairs, crossings and community reports. Share a journey with people you trust, set an arrival check-in, and reach help fast with SafeSOS.';

export interface PageMetaInfo {
  /** Shown before " · SafeRoute". Omit for the home page. */
  title?: string;
  description?: string;
  /** Public marketing page: listed in the sitemap. */
  indexable?: boolean;
  /** Also pre-rendered to static HTML at build time. */
  prerender?: boolean;
}

/** Public pages, in sitemap order. */
export const PUBLIC_PAGES: Record<string, PageMetaInfo> = {
  '/': { description: DEFAULT_DESCRIPTION, indexable: true, prerender: true },
  '/about': {
    title: 'About',
    description: 'Why SafeRoute exists, what it is and is not, and exactly where its route, lighting, crime and hazard information comes from.',
    indexable: true,
    prerender: true,
  },
  '/help': {
    title: 'Help and Support',
    description: 'Answers to common questions about routes, street lighting data, SafeCircle, SafeArrival check-ins, SafeSOS and your privacy.',
    indexable: true,
    prerender: true,
  },
  '/privacy': {
    title: 'Privacy Policy',
    description: 'What SafeRoute collects, why, and the control you have over your location and journey data.',
    indexable: true,
    prerender: true,
  },
  '/terms': { title: 'Terms of Service', description: 'The terms for using SafeRoute.', indexable: true, prerender: true },
  '/contact': { title: 'Contact', description: 'Questions, feedback or a problem with a community report? Get in touch with SafeRoute.', indexable: true, prerender: true },
  '/demo': {
    title: 'Try the demo',
    description: 'Explore SafeRoute with fictional sample data. No account needed, nothing is sent.',
    indexable: true,
  },
};

const APP_PAGES: Record<string, PageMetaInfo> = {
  '/signin': { title: 'Sign in' },
  '/signup': { title: 'Create your account' },
  '/forgot-password': { title: 'Forgot password' },
  '/reset-password': { title: 'Reset password' },
  '/verify-email': { title: 'Verify your email' },
  '/onboarding': { title: 'Welcome' },
  '/dashboard': { title: 'Dashboard' },
  '/plan': { title: 'Plan a Journey' },
  '/journey': { title: 'Active journey' },
  '/circle': { title: 'SafeCircle' },
  '/community': { title: 'Community Map' },
  '/settings': { title: 'Settings' },
  '/history': { title: 'Journey history' },
  '/sos': { title: 'SafeSOS' },
  '/moderation': { title: 'Moderation' },
};

export function pageMeta(pathname: string): PageMetaInfo {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (PUBLIC_PAGES[path]) return PUBLIC_PAGES[path];
  if (APP_PAGES[path]) return APP_PAGES[path];
  if (path.startsWith('/s/')) return { title: 'Shared journey' };
  if (path.startsWith('/invite/')) return { title: 'SafeCircle invitation' };
  return { title: 'Page not found' };
}

export function fullTitle(meta: PageMetaInfo): string {
  return meta.title ? `${meta.title} · ${SITE_NAME}` : `${SITE_NAME}: Know your route. Stay connected. Feel prepared.`;
}
