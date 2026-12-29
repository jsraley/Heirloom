/** Manifest, service worker and install prompt. Call registerPWA() once at startup. */

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export interface RegisterPWAOptions {
  /** Defaults to production builds only, so `npm run dev` is never served stale files. */
  serviceWorker?: boolean;
}

let installEvent: InstallPromptEvent | null = null;
let registered = false;
const listeners = new Set<(available: boolean) => void>();

function setInstallEvent(event: InstallPromptEvent | null): void {
  installEvent = event;
  listeners.forEach((listener) => listener(event !== null));
}

/** Reports now, and on every change, whether the install button should show. */
export function watchInstall(listener: (available: boolean) => void): () => void {
  listeners.add(listener);
  listener(installEvent !== null);
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<void> {
  const event = installEvent;
  if (!event) return;
  // A browser allows each event to prompt only once.
  setInstallEvent(null);
  await event.prompt();
}

function addHeadLink(rel: string, href: string): void {
  if (document.head.querySelector(`link[rel="${rel}"]`)) return;
  const link = document.createElement('link');
  link.rel = rel;
  link.href = href;
  document.head.append(link);
}

export function registerPWA(options: RegisterPWAOptions = {}): void {
  if (registered) return;
  registered = true;
  const base = import.meta.env.BASE_URL;
  addHeadLink('manifest', `${base}manifest.webmanifest`);
  addHeadLink('icon', `${base}icons/icon.svg`);
  addHeadLink('apple-touch-icon', `${base}icons/apple-touch-icon.png`);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    setInstallEvent(e as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => setInstallEvent(null));

  if ((options.serviceWorker ?? import.meta.env.PROD) && 'serviceWorker' in navigator) {
    const register = () => {
      // Offline play is a bonus: the game still works if registration fails.
      navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((error: unknown) => {
        console.warn('Service worker registration failed', error);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}
