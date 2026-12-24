import { useEffect, useState } from 'react';

// Chrome, Edge and Samsung Internet offer an install prompt. Keep the event so a button can use it later.
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(l => l());

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    tell();
  });
  addEventListener('appinstalled', () => { deferred = null; tell(); });
}

/** True when Tidy is already open as an installed app. */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

// iPhone and iPad Safari have no install prompt, so we show the steps instead.
const isIOSBrowser = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

export function useInstall() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick(n => n + 1);
    listeners.add(again);
    return () => { listeners.delete(again); };
  }, []);
  return {
    standalone: isStandalone(),
    canPrompt: deferred !== null,
    iosSteps: isIOSBrowser() && !isStandalone(),
    prompt: async () => {
      const e = deferred;
      if (!e) return;
      deferred = null;
      await e.prompt();
      await e.userChoice;
      tell();
    },
  };
}
