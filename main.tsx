import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({immediate: true});
  } else {
    void navigator.serviceWorker
      .getRegistrations()
      .then(async (registrations) => {
        const staleDevRegistrations = registrations.filter((registration) =>
          [registration.active, registration.waiting, registration.installing].some(
            (worker) => worker && new URL(worker.scriptURL).pathname.endsWith('/dev-sw.js')
          )
        );
        const results = await Promise.all(
          staleDevRegistrations.map((registration) => registration.unregister())
        );
        if (results.some((unregistered) => !unregistered)) {
          console.error('Some stale Vite development service workers could not be removed.');
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to remove a stale Vite development service worker:', error);
      });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
