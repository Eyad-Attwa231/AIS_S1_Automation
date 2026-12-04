import type { NotificationItem, TaskItem } from '../types/module3';

const UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TASK_NUMBER_REGEX = /TSK-[A-Z0-9]{4,8}/gi;

/**
 * Provides safe, non-blank localized title and message strings for notifications,
 * translating standard system notification prefixes in Arabic when `titleAr` /
 * `messageAr` are not stored in `public.notifications`.
 */
export function getLocalizedNotificationContent(
  notif: Pick<NotificationItem, 'title' | 'titleAr' | 'message' | 'messageAr'>,
  isAr: boolean
): { title: string; message: string } {
  const rawTitle = (notif.title ?? '').trim();
  const rawMessage = (notif.message ?? '').trim();

  if (!isAr) {
    return {
      title: rawTitle || 'System Notification',
      message: rawMessage || 'No additional details.',
    };
  }

  const explicitTitleAr = (notif.titleAr ?? '').trim();
  const explicitMessageAr = (notif.messageAr ?? '').trim();

  let localizedTitle = explicitTitleAr;
  if (!localizedTitle) {
    if (/^new task assigned$/i.test(rawTitle)) {
      localizedTitle = 'تم إسناد مهمة جديدة';
    } else if (/^task reassigned to you$/i.test(rawTitle)) {
      localizedTitle = 'تمت إعادة إسناد مهمة إليك';
    } else if (/^task reassigned$/i.test(rawTitle)) {
      localizedTitle = 'تمت إعادة إسناد المهمة';
    } else if (/^urgent sla breach:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^urgent sla breach:\s*/i, '');
      localizedTitle = `تجاوز عاجل لمهلة الـ SLA: ${rest}`;
    } else if (/^sla delayed warning:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^sla delayed warning:\s*/i, '');
      localizedTitle = `تحذير تأخر عن مهلة الـ SLA: ${rest}`;
    } else if (/^overdue task reassigned to you:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^overdue task reassigned to you:\s*/i, '');
      localizedTitle = `إعادة إسناد مهمة متأخرة إليك: ${rest}`;
    } else if (/^task auto-reassigned:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^task auto-reassigned:\s*/i, '');
      localizedTitle = `إعادة إسناد تلقائية للمهمة: ${rest}`;
    } else if (/^auto-reassignment unavailable:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^auto-reassignment unavailable:\s*/i, '');
      localizedTitle = `تعذر إعادة الإسناد التلقائي: ${rest}`;
    } else if (/^unassigned task alert:\s*(.+)$/i.test(rawTitle)) {
      const rest = rawTitle.replace(/^unassigned task alert:\s*/i, '');
      localizedTitle = `تنبيه مهمة بدون موظف متاح: ${rest}`;
    } else if (/^request resolved$/i.test(rawTitle)) {
      localizedTitle = 'تم إنجاز الطلب';
    } else {
      localizedTitle = rawTitle || 'إشعار النظام';
    }
  }

  let localizedMessage = explicitMessageAr;
  if (!localizedMessage) {
    if (/^you have been assigned task:\s*(.+)$/i.test(rawMessage)) {
      const rest = rawMessage.replace(/^you have been assigned task:\s*/i, '');
      localizedMessage = `تم إسناد المهمة التالية إليك: ${rest}`;
    } else if (/^your assigned task\s+"(.+)"\s+is overdue\.(.*)$/i.test(rawMessage)) {
      const match = rawMessage.match(/^your assigned task\s+"(.+)"\s+is overdue\.(.*)$/i);
      localizedMessage = match
        ? `مهمتك المسندة "${match[1]}" تجاوزت موعد الاستحقاق.${match[2] || ''}`
        : rawMessage;
    } else if (/is past its sla deadline!/i.test(rawMessage)) {
      localizedMessage = rawMessage
        .replace(/^Task\s+/i, 'المهمة ')
        .replace(/\s+in\s+/i, ' في قسم ')
        .replace(/\s+is past its SLA deadline!\s*/i, ' تجاوزت مهلة الـ SLA! ');
    } else {
      localizedMessage = rawMessage || 'لا توجد تفاصيل إضافية.';
    }
  }

  return {
    title: localizedTitle,
    message: localizedMessage,
  };
}

/**
 * Formats ISO timestamps into readable locale-aware date/time strings.
 */
export function formatNotificationTimestamp(
  isoString: string | null | undefined,
  isAr: boolean
): string {
  if (!isoString) {
    return '—';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return String(isoString);
  }
  return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Extracts explicit task references (UUID or TSK-XXXX) from a notification,
 * returning whether the notification actually references a task.
 */
export function extractNotificationTaskRef(
  notif: Pick<NotificationItem, 'title' | 'message'>
): {
  hasTaskReference: boolean;
  taskId?: string;
  taskNumber?: string;
} {
  const text = `${notif.title || ''} ${notif.message || ''}`;
  const uuids = text.match(UUID_REGEX);
  const taskNumbers = text.match(TASK_NUMBER_REGEX);

  // Exclude guest request resolution notifications (`Request Resolved`) from task UUID lookup
  if (/^request resolved$/i.test((notif.title || '').trim())) {
    return { hasTaskReference: false };
  }

  if (uuids && uuids.length > 0) {
    return {
      hasTaskReference: true,
      taskId: uuids[uuids.length - 1].toLowerCase(),
    };
  }

  if (taskNumbers && taskNumbers.length > 0) {
    return {
      hasTaskReference: true,
      taskNumber: taskNumbers[0].toUpperCase(),
    };
  }

  if (
    /assigned task|overdue|sla breach|reassigned/i.test(text)
  ) {
    return { hasTaskReference: true };
  }

  return { hasTaskReference: false };
}

export function resolveTaskForNotification(
  notif: Pick<NotificationItem, 'title' | 'message'>,
  tasks: TaskItem[],
  unassignedTasks: TaskItem[] = []
): {
  hasReference: boolean;
  referencedTaskId?: string;
  task: TaskItem | null;
} {
  const ref = extractNotificationTaskRef(notif);
  const pool = [...tasks, ...unassignedTasks];

  if (ref.taskId) {
    const found = pool.find((t) => t.id.toLowerCase() === ref.taskId);
    return {
      hasReference: true,
      referencedTaskId: ref.taskId,
      task: found ?? null,
    };
  }

  if (ref.taskNumber) {
    const found = pool.find((t) => t.taskNumber.toUpperCase() === ref.taskNumber);
    return {
      hasReference: true,
      referencedTaskId: found?.id,
      task: found ?? null,
    };
  }

  if (ref.hasTaskReference) {
    const lowerText = `${notif.title || ''} ${notif.message || ''}`.toLowerCase();
    const byTitle = pool.find((t) => {
      const titleEn = t.title.trim().toLowerCase();
      return titleEn.length > 3 && lowerText.includes(titleEn);
    });
    return {
      hasReference: true,
      referencedTaskId: byTitle?.id,
      task: byTitle ?? null,
    };
  }

  return {
    hasReference: false,
    task: null,
  };
}

export function isEscalationEngineNotification(notif: Pick<NotificationItem, 'title' | 'message'>): boolean {
  const combined = `${notif.title || ''} ${notif.message || ''}`;
  return (
    /URGENT SLA BREACH:|SLA Delayed Warning:|Task Auto-Reassigned:|Overdue Task Reassigned to You:|\[REASSIGNED_ONCE\]/i.test(
      combined
    )
  );
}

/**
 * Deduplicates real-time toasts across overlapping `tasks` and `notifications` channels.
 */
export class RealtimeToastDeduplicator {
  private seenMap = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = 8000) {
    this.ttlMs = ttlMs;
  }

  shouldAllow(key: string, nowMs: number = Date.now()): boolean {
    for (const [k, expiresAt] of this.seenMap.entries()) {
      if (expiresAt <= nowMs) {
        this.seenMap.delete(k);
      }
    }
    const existing = this.seenMap.get(key);
    if (existing && existing > nowMs) {
      return false;
    }
    this.seenMap.set(key, nowMs + this.ttlMs);
    return true;
  }
}
