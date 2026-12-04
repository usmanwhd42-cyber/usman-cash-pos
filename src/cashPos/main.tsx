import { createRoot } from 'react-dom/client';
import { CashPosApp } from './components/CashPosApp.tsx';
import '../index.css';

createRoot(document.getElementById('root')!).render(<CashPosApp />);

if (
  'serviceWorker' in navigator &&
  (import.meta.env.PROD ||
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/cash-pos-sw.js').catch((err) => {
      console.warn('Cash POS ServiceWorker registration error:', err);
    });
  });
}
