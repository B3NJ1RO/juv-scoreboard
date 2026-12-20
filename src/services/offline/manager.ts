import { getDefaultOfflineDatabase } from './db';
import { OfflineRepository } from './repository';
import { OfflineSyncEngine } from './syncEngine';
import { supabaseSyncAdapter } from './supabaseAdapter';

export const offlineRepository = new OfflineRepository(
  getDefaultOfflineDatabase()
);

export const offlineSyncEngine = new OfflineSyncEngine({
  repository: offlineRepository,
  adapter: supabaseSyncAdapter,
});

export function getBrowserOnlineState(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

let listenersAttached = false;

/**
 * Conecta eventos del navegador (online/offline/visibilidad) con el motor.
 * Idempotente: seguro ante montajes repetidos de React StrictMode.
 */
export function attachOfflineNetworkListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  if (!listenersAttached) {
    listenersAttached = true;

    const notifyOpen = () => {
      void offlineSyncEngine
        .setNetworkOnline(true)
        .then(() => offlineSyncEngine.syncNow())
        .catch(() => {});
    };
    const notifyClose = () => {
      void offlineSyncEngine.setNetworkOnline(false).catch(() => {});
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && getBrowserOnlineState()) {
        notifyOpen();
      }
    };

    window.addEventListener('online', notifyOpen);
    window.addEventListener('offline', notifyClose);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('online', notifyOpen);
      window.removeEventListener('offline', notifyClose);
      document.removeEventListener('visibilitychange', handleVisibility);
      listenersAttached = false;
    };
  }

  return () => {};
}
