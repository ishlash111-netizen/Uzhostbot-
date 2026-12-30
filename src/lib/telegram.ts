declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
          };
        };
        ready: () => void;
        expand: () => void;
        close: () => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        requestContact?: (callback: (sent: boolean) => void) => void;
        openTelegramLink?: (url: string) => void;
        openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
        };
      };
    };
  }
}

export function getTelegramWebApp() {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
}

export function getInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function initTelegramApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#F4F8FF');
    tg.setBackgroundColor?.('#F4F8FF');
  } catch {
    // ignore outside Telegram environment
  }
}

export function closeTelegramApp(): void {
  try {
    getTelegramWebApp()?.close?.();
  } catch {
    // ignore
  }
}

export function hapticLight(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred('light');
  } catch {
    // ignore
  }
}

export function hapticSuccess(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred('success');
  } catch {
    // ignore
  }
}

export function hapticError(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred('error');
  } catch {
    // ignore
  }
}

export function openTelegramBotLink(username: string, startParam?: string): boolean {
  const clean = String(username || '')
    .trim()
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@+/, '')
    .trim();
  if (!clean) return false;
  const query = startParam ? `?start=${encodeURIComponent(startParam)}` : '';
  const url = `https://t.me/${clean}${query}`;
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return true;
}

export function requestTelegramContact(): Promise<{ supported: boolean; sent: boolean }> {
  return new Promise((resolve) => {
    const tg = getTelegramWebApp();
    if (!tg || typeof tg.requestContact !== 'function' || !tg.initData) {
      resolve({ supported: false, sent: false });
      return;
    }
    try {
      tg.requestContact((sent: boolean) => {
        resolve({ supported: true, sent: Boolean(sent) });
      });
    } catch {
      resolve({ supported: false, sent: false });
    }
  });
}
