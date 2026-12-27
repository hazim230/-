import React, { useState } from 'react';
import { GitFork, Loader2, LogOut, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { logOut, signInWithGoogle } from '../lib/firebase.ts';
import type { AppUser } from '../shared/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export const AuthGate: React.FC<{
  pendingUser: AppUser | null;
  error: string | null;
  onSignedIn: () => void;
}> = ({ pendingUser, error, onSignedIn }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLocalError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      onSignedIn();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setLocalError('تم إغلاق نافذة تسجيل الدخول قبل إكمال العملية.');
      } else {
        setLocalError('تعذر تسجيل الدخول حالياً، يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  if (pendingUser && !pendingUser.isActive) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F3EE] p-5">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFFBEB] text-[#B45309]">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#14213D]">حسابك بانتظار التفعيل</h1>
          <p className="mt-3 text-sm leading-relaxed text-[#14213D]/70">
            تم تسجيل دخولك بنجاح بالبريد{' '}
            <span className="font-mono text-[#14213D] font-semibold" dir="ltr">
              {pendingUser.email}
            </span>
            ، لكن الحساب يحتاج تفعيل من مدير النظام قبل الوصول إلى بيانات المخزون.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={onSignedIn}
              className="min-h-[48px] w-full rounded-xl bg-[#14213D] text-sm font-semibold text-white transition hover:bg-[#1E2F54] cursor-pointer"
            >
              التحقق من التفعيل
            </button>
            <button
              type="button"
              onClick={() => logOut()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#EFEAE2] text-sm font-semibold text-[#14213D] transition hover:bg-[#E5DEC9] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F3EE] p-4 sm:p-8">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-sm lg:grid-cols-2">
        {/* Right side (RTL start): Brand & Login action */}
        <div className="flex flex-col justify-center p-8 sm:p-12">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="مخزني" className="h-12 w-12 rounded-2xl shadow-sm" />
            <span className="font-display text-3xl font-extrabold text-[#14213D]">مخزني</span>
          </div>

          <h1 className="mt-7 font-display text-2xl font-bold leading-snug text-[#14213D] sm:text-3xl [text-wrap:balance]">
            إدارة مخزون مرنة تتكيّف مع أي نوع بضاعة
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#14213D]/70 sm:text-base">
            ابنِ شجرة فروع ومواصفات مخصصة لكل منتج، عدّل الكميات من الهاتف أو الكمبيوتر، وتابع
            تعديلات فريقك لحظياً بدون تكرار أو فقدان للبيانات.
          </p>

          {(error || localError) && (
            <div className="mt-5 rounded-xl bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
              {error || localError}
            </div>
          )}

          <div className="mt-7 space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={handleLogin}
              className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-xl bg-[#14213D] px-6 text-base font-semibold text-white transition hover:bg-[#1E2F54] active:scale-[0.99] disabled:opacity-70 cursor-pointer"
            >
              {signingIn ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 2.7 14.7 1.8 12 1.8 6.5 1.8 2 6.3 2 11.8s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.8H12z"
                  />
                </svg>
              )}
              <span>تسجيل الدخول بحساب Google</span>
            </button>
            <PWAInstallButton variant="full" />
          </div>

          <p className="mt-6 text-xs leading-relaxed text-[#14213D]/55">
            جميع المستخدمين يعملون على نفس قاعدة البيانات مباشرة، وأي موظف جديد يسجّل الدخول ينضم
            بحساب موظف حسب الصلاحيات التي يحددها المدير.
          </p>
        </div>

        {/* Left side (RTL end): Calm visual feature panel */}
        <div className="hidden flex-col justify-between bg-[#14213D] p-10 text-white lg:flex">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#A78BFA]">مصمم للفرق والمتاجر والمستودعات</p>
            <h2 className="font-display text-2xl font-bold leading-snug">
              تحكم دقيق بالكميات والفروع في شاشة واحدة
            </h2>
          </div>

          <div className="space-y-5 py-8">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#6D28D9]/30 text-[#C4B5FD]">
                <GitFork className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-white">شجرة ديناميكية غير محدودة</h3>
                <p className="mt-1 text-sm text-white/70">
                  بدون أي مقاسات أو ألوان أو حقول ثابتة؛ أنشئ فروعك ومواصفاتك وصورك بحرية كاملة.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#15803D]/30 text-[#6EE7B7]">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-white">مزامنة فورية متعددة المستخدمين</h3>
                <p className="mt-1 text-sm text-white/70">
                  تعديلات الموظفين تظهر لحظياً على جميع الأجهزة مع حفظ ذري يمنع فقدان الكميات.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-white">جاهز للهاتف والكمبيوتر</h3>
                <p className="mt-1 text-sm text-white/70">
                  واجهة عربية سريعة بأزرار كبيرة قابلة للتثبيت كتطبيق PWA مع تقارير وملفات Excel.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-5 text-xs text-white/55">
            سجل عمليات كامل · صلاحيات مخصصة · نسخ احتياطي فوري
          </div>
        </div>
      </div>
    </div>
  );
};
