import React, { useEffect, useMemo, useState } from 'react';
import type { AppUser } from '../shared/types.ts';

type TimePeriod = 'morning' | 'afternoon' | 'evening';

function getIraqHour(): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Baghdad',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const parsed = Number.parseInt(formatted, 10);
    return Number.isFinite(parsed) ? parsed % 24 : new Date().getHours();
  } catch {
    return new Date().getHours();
  }
}

function getPeriodFromHour(hour: number): TimePeriod {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

function pickRandom<T>(arr: readonly T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

const GREETINGS: Record<TimePeriod, readonly string[]> = {
  morning: ['صباح الخير'],
  afternoon: ['حياك الله', 'نورت النظام', 'أهلاً بك'],
  evening: ['مساء الخير', 'حياك الله', 'نورت النظام'],
};

const SUBTITLES: Record<TimePeriod, readonly string[]> = {
  morning: ['نتمنى لك يوماً موفقاً.', 'بداية جميلة ليوم مليء بالتوفيق.', 'جاهزون لإدارة متجرك بكل سلاسة.'],
  afternoon: ['نتمنى لك يوماً موفقاً.', 'كل التوفيق في عملك اليوم.', 'إدارة سريعة ودقيقة لمخزونك.'],
  evening: ['مساء مليء بالنجاح والتوفيق.', 'نتمنى لك وقتاً موفقاً.', 'كل التفاصيل جاهزة لخدمتك.'],
};

const WELCOME_SESSION_KEY = 'elia_welcome_shown_for_user';

export function shouldShowWelcomeForUser(userId: number): boolean {
  try {
    return sessionStorage.getItem(WELCOME_SESSION_KEY) !== String(userId);
  } catch {
    return false;
  }
}

export function markWelcomeShownForUser(userId: number): void {
  try {
    sessionStorage.setItem(WELCOME_SESSION_KEY, String(userId));
  } catch {
    // ignore storage quota errors
  }
}

export function resetWelcomeSession(): void {
  try {
    sessionStorage.removeItem(WELCOME_SESSION_KEY);
  } catch {
    // ignore
  }
}

export const WelcomeSplash: React.FC<{
  user: AppUser;
  storeName: string;
  onDismiss: () => void;
}> = ({ user, storeName, onDismiss }) => {
  const [exiting, setExiting] = useState(false);

  const greetingData = useMemo(() => {
    const hour = getIraqHour();
    const period = getPeriodFromHour(hour);
    const seed = user.id * 31 + Math.floor(Date.now() / 60000);
    const firstName = user.displayName.trim().split(/\s+/)[0] || user.displayName.trim() || 'عزيزنا';
    const prefix = pickRandom(GREETINGS[period], seed);
    const subtitle = pickRandom(SUBTITLES[period], seed + 7);
    return { period, firstName, prefix, subtitle };
  }, [user.displayName, user.id]);

  const handleClose = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onDismiss, 220);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setExiting(true);
      window.setTimeout(onDismiss, 220);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  const isEvening = greetingData.period === 'evening';
  const roleLabel = user.role === 'admin' ? 'مدير النظام' : 'موظف';

  return (
    <div
      className={`fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden px-6 transition-opacity duration-200 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background: isEvening
          ? 'linear-gradient(155deg, #18223D 0%, #262A4F 52%, #3D2B42 100%)'
          : greetingData.period === 'morning'
          ? 'linear-gradient(155deg, #FDF6F0 0%, #FCEEF2 52%, #F5EAE0 100%)'
          : 'linear-gradient(155deg, #FBF7F2 0%, #F4ECE3 55%, #F8E8EE 100%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="واجهة الترحيب"
    >
      <style>{`
        @keyframes welcomeFloat {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-7px) rotate(3deg); }
        }
        @keyframes welcomeSunSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes welcomeRise {
          0% { opacity: 0; transform: translateY(14px) scale(0.97); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
        @keyframes welcomeProgress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes welcomeTwinkle {
          0%, 100% { opacity: 0.35; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .welcome-anim { animation: none !important; }
        }
      `}</style>

      {/* Skip button */}
      <button
        type="button"
        onClick={handleClose}
        className={`absolute top-5 left-5 min-h-[44px] rounded-xl px-4 text-sm font-bold transition cursor-pointer ${
          isEvening
            ? 'bg-white/12 text-white hover:bg-white/20'
            : 'bg-[#14213D]/8 text-[#14213D] hover:bg-[#14213D]/14'
        }`}
      >
        تخطي
      </button>

      {/* Ambient decorative sky graphic (Sun or Moon) */}
      <div className="relative mb-6 flex h-24 w-24 items-center justify-center">
        {isEvening ? (
          <svg
            viewBox="0 0 120 120"
            className="h-24 w-24 welcome-anim"
            style={{ animation: 'welcomeFloat 3.4s ease-in-out infinite' }}
            aria-hidden="true"
          >
            <circle cx="60" cy="60" r="44" fill="rgba(255,244,214,0.10)" />
            <path
              d="M72 28a30 30 0 1 0 18 54A25 25 0 1 1 72 28Z"
              fill="#FDE68A"
            />
            <circle
              cx="88"
              cy="34"
              r="3"
              fill="#FEF3C7"
              className="welcome-anim"
              style={{ animation: 'welcomeTwinkle 2s ease-in-out infinite' }}
            />
            <circle
              cx="30"
              cy="40"
              r="2.4"
              fill="#FCE7F3"
              className="welcome-anim"
              style={{ animation: 'welcomeTwinkle 2.6s ease-in-out 0.5s infinite' }}
            />
            <circle
              cx="94"
              cy="56"
              r="2"
              fill="#FEF3C7"
              className="welcome-anim"
              style={{ animation: 'welcomeTwinkle 2.2s ease-in-out 0.9s infinite' }}
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 120 120"
            className="h-24 w-24 welcome-anim"
            style={{ animation: 'welcomeFloat 3.2s ease-in-out infinite' }}
            aria-hidden="true"
          >
            <g
              style={{ transformOrigin: '60px 60px', animation: 'welcomeSunSpin 22s linear infinite' }}
              className="welcome-anim"
              stroke="#E59A4B"
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.7"
            >
              <line x1="60" y1="14" x2="60" y2="25" />
              <line x1="60" y1="95" x2="60" y2="106" />
              <line x1="14" y1="60" x2="25" y2="60" />
              <line x1="95" y1="60" x2="106" y2="60" />
              <line x1="27" y1="27" x2="35" y2="35" />
              <line x1="85" y1="85" x2="93" y2="93" />
              <line x1="93" y1="27" x2="85" y2="35" />
              <line x1="35" y1="85" x2="27" y2="93" />
            </g>
            <circle cx="60" cy="60" r="24" fill="#FBBF24" />
            <circle cx="60" cy="60" r="18" fill="#FDE68A" />
          </svg>
        )}
      </div>

      {/* Store Logo */}
      <div
        className="mb-4 flex items-center gap-3 welcome-anim"
        style={{ animation: 'welcomeRise 450ms cubic-bezier(0.16, 1, 0.3, 1) both' }}
      >
        <img
          src="/icon.svg"
          alt={storeName}
          className="h-12 w-12 rounded-2xl shadow-md"
        />
        <span
          className={`font-display text-lg font-bold ${
            isEvening ? 'text-white/90' : 'text-[#8F485E]'
          }`}
        >
          {storeName || 'مخزني'}
        </span>
      </div>

      {/* Greeting Headline */}
      <div
        className="max-w-md text-center space-y-2.5 welcome-anim"
        style={{ animation: 'welcomeRise 550ms cubic-bezier(0.16, 1, 0.3, 1) 80ms both' }}
      >
        <h1
          className={`font-display text-3xl sm:text-4xl font-extrabold leading-tight ${
            isEvening ? 'text-white' : 'text-[#14213D]'
          }`}
          style={{ textWrap: 'balance' }}
        >
          {greetingData.prefix}، {greetingData.firstName}.
        </h1>
        <p
          className={`text-sm font-semibold ${
            isEvening ? 'text-[#F6DDE3]' : 'text-[#8F485E]'
          }`}
        >
          {roleLabel}
          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
          <span>{user.displayName}</span>
        </p>
        <p
          className={`text-sm leading-relaxed ${
            isEvening ? 'text-white/75' : 'text-[#14213D]/70'
          }`}
        >
          {greetingData.subtitle}
        </p>
      </div>

      {/* 3-second progress bar */}
      <div
        className={`mt-8 h-1 w-44 overflow-hidden rounded-full ${
          isEvening ? 'bg-white/15' : 'bg-[#14213D]/10'
        }`}
      >
        <div
          className={`h-full w-full origin-right welcome-anim ${
            isEvening ? 'bg-[#FDE68A]' : 'bg-[#8F485E]'
          }`}
          style={{ animation: 'welcomeProgress 2800ms linear forwards' }}
        />
      </div>
    </div>
  );
};
