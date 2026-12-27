import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#6D28D9] text-white font-medium transition hover:bg-[#5B21B6] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'full' ? 'w-full min-h-[44px] px-4 py-2.5 text-sm' : 'min-h-[40px] px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS || variant === 'full') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border border-[#14213D]/15 bg-white text-[#14213D] font-medium transition hover:bg-[#EFEAE2] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
            variant === 'full' ? 'w-full min-h-[44px] px-4 py-2.5 text-sm' : 'min-h-[40px] px-3 py-2 text-xs'
          }`}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>{isIOS ? 'تثبيت على iPhone' : 'طريقة تثبيت التطبيق'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-display text-lg font-bold text-[#14213D]">تثبيت «مخزني» على جهازك</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="إغلاق"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D]/70 hover:bg-[#EFEAE2] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#14213D]/80">
                <p>
                  <strong className="text-[#14213D]">على iPhone / iPad (Safari):</strong>
                  <br />
                  اضغط على زر المشاركة <Share className="inline h-4 w-4 mx-0.5 text-[#6D28D9]" /> ثم اختر{' '}
                  <strong>إضافة إلى الشاشة الرئيسية</strong>.
                </p>
                <p>
                  <strong className="text-[#14213D]">على Android أو الكمبيوتر (Chrome / Edge):</strong>
                  <br />
                  افتح قائمة المتصفح واختر <strong>تثبيت التطبيق</strong> أو أيقونة التثبيت في شريط العنوان.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#14213D] text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6 no-print">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>لا يوجد اتصال بالإنترنت — قد لا تُحفظ التعديلات الجديدة</span>
    </div>
  );
};
