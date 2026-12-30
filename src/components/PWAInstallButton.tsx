import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          install().catch(() => {});
        }}
        className={
          compact
            ? 'min-h-[38px] px-3 rounded-xl bg-brand-amber/15 hover:bg-brand-amber/25 border border-brand-amber/45 text-xs font-semibold text-brand-amber flex items-center gap-1.5 cursor-pointer whitespace-nowrap'
            : 'w-full min-h-[44px] px-4 rounded-xl bg-[#F9C938] hover:bg-[#FFD861] text-[#111215] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Cài App' : 'Thêm The Walking Wacom ra Màn hình chính'}</span>
      </button>
    );
  }

  if (isIOS || !compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'min-h-[38px] px-3 rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-xs font-semibold text-ink-gold flex items-center gap-1.5 cursor-pointer whitespace-nowrap'
              : 'w-full min-h-[44px] px-4 rounded-xl bg-surface-sub hover:bg-surface-hover border border-brand-amber/45 text-xs font-semibold text-brand-amber flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>{isIOS ? 'Lưu App ra iPhone' : 'Hướng dẫn lưu ra Màn hình chính'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm bg-surface-card border border-line rounded-2xl p-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <img
                    src="/icon-192.png"
                    alt="The Walking Wacom Icon"
                    loading="lazy"
                    decoding="async"
                    className="w-12 h-12 rounded-xl border border-line"
                  />
                  <div>
                    <h3 className="text-sm font-bold text-ink-gold">The Walking Wacom</h3>
                    <p className="text-xs text-ink-muted">Thêm vào Màn hình chính</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-ink-body leading-relaxed">
                <p className="flex items-start gap-2">
                  <span className="font-mono font-bold text-brand-amber">1.</span>
                  <span>
                    Trên Safari (iOS), bấm nút <strong className="text-ink inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-brand-cyan" /> Chia sẻ</strong> ở thanh dưới cùng (hoặc menu <strong>⋮</strong> trên Chrome Android).
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="font-mono font-bold text-brand-amber">2.</span>
                  <span>
                    Chọn <strong className="text-ink">Thêm vào MH chính (Add to Home Screen)</strong> để lưu biểu tượng Wacom nền đen lì.
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[42px] rounded-xl bg-brand-cyan text-white dark:text-[#0F1115] font-bold text-xs cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ isOnline: boolean }> = ({ isOnline }) => {
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="sticky top-14 z-30 w-full bg-[#E10E75]/95 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mất kết nối mạng — Ứng dụng đang chạy chế độ Offline và sẽ tự đồng bộ khi có mạng lại.</span>
    </div>
  );
};
