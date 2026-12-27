import type { AdminNotificationRecord, NotificationSoundTone } from '../shared/types.ts';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Autoplay policies may block until first gesture
    });
  }
  return sharedAudioCtx;
}

export function playAdminNotificationSound(
  tone: NotificationSoundTone = 'chime',
  volume = 0.75
): void {
  const safeVol = Math.max(0.02, Math.min(1, Number.isFinite(volume) ? volume : 0.75));
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(safeVol * 0.25, now);
    master.connect(ctx.destination);

    const scheduleNote = (
      freq: number,
      startOffset: number,
      duration: number,
      wave: OscillatorType = 'sine',
      peak = 1
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (tone === 'bell') {
      scheduleNote(880, 0, 0.45, 'triangle', 1);
      scheduleNote(1760, 0, 0.28, 'sine', 0.35);
      scheduleNote(1320, 0.14, 0.4, 'triangle', 0.85);
    } else if (tone === 'ping') {
      scheduleNote(1046.5, 0, 0.18, 'sine', 1);
      scheduleNote(1318.5, 0.09, 0.25, 'sine', 0.75);
    } else if (tone === 'soft') {
      scheduleNote(523.25, 0, 0.28, 'sine', 0.65);
      scheduleNote(659.25, 0.14, 0.35, 'sine', 0.55);
    } else {
      // 'chime' — distinct executive three-note rising chime
      scheduleNote(587.33, 0, 0.24, 'triangle', 0.9);
      scheduleNote(880, 0.1, 0.28, 'sine', 1);
      scheduleNote(1174.66, 0.2, 0.38, 'sine', 0.85);
    }
  } catch {
    // Ignore audio errors on restricted browsers
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserAdminNotification(notification: AdminNotificationRecord): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(notification.title, {
      body: [notification.actorName, notification.details].filter(Boolean).join(' — '),
      tag: `admin-notif-${notification.id}`,
      silent: true, // Sound is handled by our custom Web Audio synthesizer
    });
  } catch {
    // Ignore browser notification errors in iframes/mobile webviews
  }
}

export const NOTIFICATION_TONE_OPTIONS: Array<{ value: NotificationSoundTone; label: string }> = [
  { value: 'chime', label: 'رنين ثلاثي واضح' },
  { value: 'bell', label: 'جرس مميز' },
  { value: 'ping', label: 'نغمة سريعة' },
  { value: 'soft', label: 'تنبيه هادئ' },
];
