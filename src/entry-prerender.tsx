/**
 * Build-time entry used by scripts/prerender.mjs to turn the public pages into
 * static HTML, so search engines and link previews see real content before
 * any JavaScript runs. The browser still starts the app normally from main.tsx.
 */
import { renderToPipeableStream } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import App from './App';

export { PUBLIC_PAGES, fullTitle, pageMeta, DEFAULT_DESCRIPTION, DEFAULT_SITE_URL } from './lib/seo';

export function render(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let html = '';
    const decoder = new TextDecoder();
    // The minimal writable React needs, so no Node type definitions are required.
    const sink = {
      write(chunk: string | Uint8Array) {
        html += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
        return true;
      },
      end() {
        resolve(html);
      },
      on() {
        return sink;
      },
      once() {
        return sink;
      },
      emit() {
        return true;
      },
      removeListener() {
        return sink;
      },
    };
    const stream = renderToPipeableStream(
      <StaticRouter location={url}>
        <App />
      </StaticRouter>,
      {
        // Wait for lazy pages (About, Help, ...) so their content is in the HTML.
        onAllReady: () => stream.pipe(sink as unknown as NodeJS.WritableStream),
        onShellError: reject,
        onError: (e) => reject(e),
      },
    );
  });
}
