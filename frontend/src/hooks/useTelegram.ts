import { useEffect, useMemo, useState } from 'react';

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
}

interface TelegramThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
}

type ThemeMode = 'light' | 'dark' | 'telegram';

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  close: () => void;
  enableClosingConfirmation: () => void;
  disableClosingConfirmation: () => void;
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, callback?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void) => void;
  showPopup: (params: {
    title?: string;
    message: string;
    buttons?: Array<{ id?: string; type?: string; text: string }>;
  }) => void;
  HapticFeedback: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  BackButton: {
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
  MainButton: {
    show: () => void;
    hide: () => void;
    setText: (text: string) => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
  initDataUnsafe: {
    user?: TelegramUser;
  };
  viewportHeight: number;
  themeParams?: TelegramThemeParams;
  colorScheme?: 'light' | 'dark';
  onEvent: (eventType: string, callback: () => void) => void;
  offEvent: (eventType: string, callback: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp: TelegramWebApp;
    };
  }
}

const THEME_STORAGE_KEY = 'nexus-bro-theme-mode';

const getDevUser = (): TelegramUser | null => {
  const params = new URLSearchParams(window.location.search);
  const isDevMode =
    params.get('dev') === 'true' || localStorage.getItem('telegram_dev_mode') === 'true';
  const isDevEnvironment = import.meta.env.DEV || isDevMode;

  if (!isDevEnvironment) {
    return null;
  }

  const devTelegramId = Number(import.meta.env.VITE_DEV_TELEGRAM_ID ?? '');

  if (Number.isFinite(devTelegramId) && devTelegramId > 0) {
    return {
      id: devTelegramId,
      username: import.meta.env.VITE_DEV_TELEGRAM_USERNAME,
      first_name: import.meta.env.VITE_DEV_TELEGRAM_FIRST_NAME,
      last_name: import.meta.env.VITE_DEV_TELEGRAM_LAST_NAME,
    };
  }

  return {
    id: 123456789,
    username: 'dev_user',
    first_name: 'Dev',
    last_name: 'Tester',
  };
};

const getStoredThemeMode = (): ThemeMode => {
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' || stored === 'telegram' ? stored : 'telegram';
};

const applyTelegramThemeVars = (webApp?: TelegramWebApp) => {
  const root = document.documentElement;
  const theme = webApp?.themeParams;

  if (!theme) {
    return;
  }

  if (theme.bg_color) {
    root.style.setProperty('--tg-theme-bg-color', theme.bg_color);
  }

  if (theme.secondary_bg_color) {
    root.style.setProperty('--tg-theme-secondary-bg-color', theme.secondary_bg_color);
  }

  if (theme.text_color) {
    root.style.setProperty('--tg-theme-text-color', theme.text_color);
  }

  if (theme.hint_color) {
    root.style.setProperty('--tg-theme-hint-color', theme.hint_color);
  }

  if (theme.link_color) {
    root.style.setProperty('--tg-theme-link-color', theme.link_color);
  }

  if (theme.button_color) {
    root.style.setProperty('--tg-theme-button-color', theme.button_color);
  }

  if (theme.button_text_color) {
    root.style.setProperty('--tg-theme-button-text-color', theme.button_text_color);
  }
};

const resolveAppliedTheme = (
  mode: ThemeMode,
  colorScheme: TelegramWebApp['colorScheme'],
): 'light' | 'dark' => {
  if (mode === 'light' || mode === 'dark') {
    return mode;
  }

  return colorScheme === 'dark' ? 'dark' : 'light';
};

const applyThemeMode = (mode: ThemeMode, colorScheme: TelegramWebApp['colorScheme']) => {
  const root = document.documentElement;
  const appliedTheme = resolveAppliedTheme(mode, colorScheme);

  root.dataset.theme = appliedTheme;
  root.style.colorScheme = appliedTheme;
  window.localStorage.setItem(THEME_STORAGE_KEY, mode);
};

export const useTelegram = () => {
  const [user, setUser] = useState<TelegramUser | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [viewportHeight, setViewportHeight] = useState('100vh');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStoredThemeMode());
  const [telegramColorScheme, setTelegramColorScheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const updateViewportHeight = () => {
      setViewportHeight(`${window.Telegram?.WebApp?.viewportHeight ?? window.innerHeight}px`);
    };

    const webApp = window.Telegram?.WebApp;
    const handleThemeChanged = () => {
      applyTelegramThemeVars(webApp);
      setTelegramColorScheme(webApp?.colorScheme === 'dark' ? 'dark' : 'light');
    };

    if (webApp) {
      webApp.ready();
      webApp.expand();
      handleThemeChanged();
      updateViewportHeight();
      webApp.onEvent('viewportChanged', updateViewportHeight);
      webApp.onEvent('themeChanged', handleThemeChanged);
      setUser(webApp.initDataUnsafe.user ?? null);
      setIsReady(true);

      return () => {
        webApp.offEvent('viewportChanged', updateViewportHeight);
        webApp.offEvent('themeChanged', handleThemeChanged);
      };
    }

    setUser(getDevUser());
    updateViewportHeight();
    setIsReady(true);

    return undefined;
  }, []);

  useEffect(() => {
    applyThemeMode(themeMode, telegramColorScheme);
  }, [telegramColorScheme, themeMode]);

  const appliedTheme = useMemo(
    () => resolveAppliedTheme(themeMode, telegramColorScheme),
    [telegramColorScheme, themeMode],
  );

  const showAlert = (message: string) => {
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.showPopup({ message });
      return;
    }

    window.alert(message);
  };

  const hapticImpact = (
    style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'medium',
  ) => {
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(style);
  };

  const hapticNotification = (type: 'error' | 'success' | 'warning' = 'success') => {
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred(type);
  };

  const cycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'telegram' ? 'light' : prev === 'light' ? 'dark' : 'telegram'));
  };

  const openTelegramLink = (url: string) => {
    if (window.Telegram?.WebApp?.openTelegramLink) {
      window.Telegram.WebApp.openTelegramLink(url);
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const openInvoice = (
    url: string,
    callback?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void,
  ) => {
    if (window.Telegram?.WebApp?.openInvoice) {
      window.Telegram.WebApp.openInvoice(url, callback);
      return true;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
    return false;
  };

  return {
    user,
    isReady,
    viewportHeight,
    themeMode,
    appliedTheme,
    setThemeMode,
    cycleThemeMode,
    showAlert,
    hapticImpact,
    hapticNotification,
    openTelegramLink,
    openInvoice,
    webApp: window.Telegram?.WebApp,
  };
};
