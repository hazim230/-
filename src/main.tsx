import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { PublicCatalogPage } from './pages/PublicCatalogPage.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

// Route public customer catalog links (/catalog/:slug) directly with NO login required
const catalogMatch = window.location.pathname.match(/^\/catalog\/([a-zA-Z0-9-]{4,40})\/?$/);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {catalogMatch ? <PublicCatalogPage slug={catalogMatch[1]} /> : <App />}
  </StrictMode>
);
