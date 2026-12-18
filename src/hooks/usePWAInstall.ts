import {useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let listenersInitialized = false;
const promptSubscribers = new Set<(prompt: BeforeInstallPromptEvent | null) => void>();
const installedSubscribers = new Set<(installed: boolean) => void>();

function notifyPromptSubscribers() {
  for (const cb of promptSubscribers) {
    cb(sharedDeferredPrompt);
  }
}

function notifyInstalledSubscribers(installed: boolean) {
  for (const cb of installedSubscribers) {
    cb(installed);
  }
}

function ensureGlobalPwaListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptSubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    notifyPromptSubscribers();
    notifyInstalledSubscribers(true);
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    ensureGlobalPwaListeners();
    setIsInstalled(detectStandalone());
    setDeferredPrompt(sharedDeferredPrompt);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    const onPrompt = (p: BeforeInstallPromptEvent | null) => setDeferredPrompt(p);
    const onInstalled = (installed: boolean) => setIsInstalled(installed);
    promptSubscribers.add(onPrompt);
    installedSubscribers.add(onInstalled);

    return () => {
      promptSubscribers.delete(onPrompt);
      installedSubscribers.delete(onInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = sharedDeferredPrompt || deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const {outcome} = await promptEvent.userChoice;
      sharedDeferredPrompt = null;
      notifyPromptSubscribers();
      if (outcome === 'accepted') {
        notifyInstalledSubscribers(true);
        return true;
      }
      return false;
    } catch {
      sharedDeferredPrompt = null;
      notifyPromptSubscribers();
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}
