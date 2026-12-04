const ALERT_PREFS_STORAGE_KEY = 'hms_m3_alert_preferences_v1';

export interface AlertPreferences {
  desktopEnabled: boolean;
  soundEnabled: boolean;
  muted: boolean;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  desktopEnabled: false,
  soundEnabled: false,
  muted: false,
};

export function loadAlertPreferences(): AlertPreferences {
  try {
    const raw = localStorage.getItem(ALERT_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AlertPreferences>;
    return {
      desktopEnabled: Boolean(parsed.desktopEnabled),
      soundEnabled: Boolean(parsed.soundEnabled),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return DEFAULT_ALERT_PREFERENCES;
  }
}

export function saveAlertPreferences(prefs: AlertPreferences): void {
  try {
    localStorage.setItem(ALERT_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export async function requestDesktopNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

const alertedEventIds = new Set<string>();

export function triggerOptionalAlertSideEffects(
  eventKey: string,
  payload: { title: string; body: string; urgent?: boolean },
  prefs: AlertPreferences
): void {
  if (alertedEventIds.has(eventKey)) {
    return;
  }
  alertedEventIds.add(eventKey);
  if (alertedEventIds.size > 200) {
    const oldest = alertedEventIds.values().next().value;
    if (oldest) alertedEventIds.delete(oldest);
  }

  if (prefs.soundEnabled && !prefs.muted) {
    playGentleAlertTone(Boolean(payload.urgent));
  }

  if (
    prefs.desktopEnabled &&
    !prefs.muted &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(payload.title, {
        body: payload.body,
        tag: eventKey,
      });
    } catch {
      // Never block UI if desktop notification fails
    }
  }
}

function playGentleAlertTone(urgent: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 660 : 523.25, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Gracefully ignore when browser blocks autoplay or lacks Web Audio
  }
}
