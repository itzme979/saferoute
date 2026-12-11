import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { initPwa } from './lib/pwa';
import { initTheme } from './lib/theme';
import '@fontsource-variable/plus-jakarta-sans';
import './index.css';

initTheme();
initPwa();

const container = document.getElementById('root')!;
const app = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// Public pages arrive pre-rendered (scripts/prerender.mjs): take over that HTML
// instead of replacing it, so there is no flash while lazy pages load. If the
// visitor's state differs from the build (signed in, demo), React re-renders.
if (container.hasChildNodes()) hydrateRoot(container, app);
else createRoot(container).render(app);
