import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { applySeason } from './ui/season';
import { applyTheme } from './ui/theme';

applyTheme();
applySeason();
document.addEventListener('visibilitychange', applySeason);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// works offline once opened: the worker keeps this build's files (see service-worker.mjs)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
