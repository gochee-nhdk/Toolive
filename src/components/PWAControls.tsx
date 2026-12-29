import React, { useEffect, useState } from 'react';
import { Download, Wifi, WifiOff } from 'lucide-react';
import { UiLang } from '../utils/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return online;
}

export const OfflineIndicator: React.FC<{ isOnline: boolean; lang: UiLang }> = ({ isOnline, lang }) => {
  if (isOnline) {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
        title={lang === 'vi' ? 'Trực tuyến — Kết nối kho học thuật miễn phí & bộ xử lý cục bộ' : 'Online — Free Open Academic APIs + Local Engines ready'}
      >
        <Wifi className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">{lang === 'vi' ? '0đ · Trực tuyến' : '$0 · Online'}</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200"
      title={lang === 'vi' ? 'Chế độ Ngoại tuyến — Đang chạy 100% trên trình duyệt với Kho Tri thức Cục bộ' : 'Offline Mode — Running 100% locally in-browser'}
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>{lang === 'vi' ? 'Ngoại tuyến (Local-Only)' : 'Offline (Local-Only)'}</span>
    </span>
  );
};

export const PWAInstallButton: React.FC<{ lang: UiLang }> = ({ lang }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(display-mode: standalone)').matches;
  });

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled || !deferredPrompt) return null;

  const triggerInstall = async () => {
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setIsInstalled(true);
    setDeferredPrompt(null);
  };

  return (
    <button
      onClick={triggerInstall}
      className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
      title={lang === 'vi' ? 'Cài đặt ứng dụng cục bộ (PWA) dùng ngoại tuyến' : 'Install offline-ready PWA'}
    >
      <Download className="w-3.5 h-3.5" />
      <span>{lang === 'vi' ? 'Cài PWA' : 'Install App'}</span>
    </button>
  );
};
