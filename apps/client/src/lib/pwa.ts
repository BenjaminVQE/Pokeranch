import { registerSW } from 'virtual:pwa-register';
import { useUi } from '../stores/ui';

/**
 * Service worker (the game works as an installed app, and keeps its pictures). Players must never be stuck on an old
 * version after a release: the page looks for a new one every 10 minutes and whenever the player comes back to it; when
 * one is found, `updateReady` shows the « Mettre à jour » banner (see UpdateBanner), which applies it.
 */
export function startPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let registration: ServiceWorkerRegistration | undefined;
  // Applies the new version: the waiting service worker takes over, then the page reloads on it
  const apply = () => {
    const waiting = registration?.waiting;
    if (!waiting) return location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => location.reload(), 4000); // (if the switch is slow, the reload still comes)
  };
  registerSW({
    immediate: true,
    onNeedRefresh() {
      useUi.getState().setUpdate(apply);
    },
    onRegisteredSW(_url, reg) {
      registration = reg;
      if (!reg) return;
      const check = () => void reg.update().catch(() => {});
      setInterval(check, 10 * 60_000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) check();
      });
    },
  });
  // A page that asks for a file of an old version that is gone (after a release) cannot go on: it reloads, once
  window.addEventListener('vite:preloadError', () => {
    if (sessionStorage.getItem('pokeranch.preloadReload')) return;
    sessionStorage.setItem('pokeranch.preloadReload', '1');
    location.reload();
  });
}
