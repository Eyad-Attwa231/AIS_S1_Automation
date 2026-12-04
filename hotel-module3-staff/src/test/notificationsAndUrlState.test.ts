import { describe, expect, it } from 'vitest';
import {
  formatNotificationTimestamp,
  getLocalizedNotificationContent,
  RealtimeToastDeduplicator,
  resolveTaskForNotification,
} from '../utils/notificationUtils';
import {
  buildSearchWithState,
  clampPageNumber,
  parsePageFromSearch,
  parseTasksFiltersFromSearch,
} from '../utils/urlState';
import type { TaskItem } from '../types/module3';

const sampleTask: TaskItem = {
  id: 'dd45faf7-9737-45af-b6ed-f2f81cd95665',
  taskNumber: 'TSK-DD45FAF7',
  title: 'Guest requested additional towels',
  description: 'Deliver 2 bath towels',
  status: 'assigned',
  priority: 'high',
  departmentId: 'dept-1',
  departmentName: 'Room Service',
  createdAt: '2026-11-25T10:00:00.000Z',
  dueAt: '2026-11-25T14:00:00.000Z',
};

describe('Notification Localization, Task Resolution & URL Filter Sync', () => {
  it('never renders blank Arabic notification titles or messages when titleAr/messageAr are missing', () => {
    const rawNotif = {
      title: 'URGENT SLA BREACH: [Room 201] Towels',
      message:
        'Task "[Room 201] Towels" in Room Service is past its SLA deadline! Ref: dd45faf7-9737-45af-b6ed-f2f81cd95665',
    };

    const ar = getLocalizedNotificationContent(rawNotif, true);
    expect(ar.title.length).toBeGreaterThan(5);
    expect(ar.title).toContain('تجاوز عاجل لمهلة الـ SLA');
    expect(ar.message.length).toBeGreaterThan(5);

    const blankNotif = { title: '', message: '' };
    const arFallback = getLocalizedNotificationContent(blankNotif, true);
    expect(arFallback.title).toBe('إشعار النظام');
    expect(arFallback.message).toBe('لا توجد تفاصيل إضافية.');
  });

  it('formats notification timestamps in locale-aware format and handles invalid dates', () => {
    expect(formatNotificationTimestamp(null, false)).toBe('—');
    expect(formatNotificationTimestamp('2026-11-25T14:30:00.000Z', false)).not.toContain(
      '2026-11-25T14:30:00.000Z'
    );
    expect(formatNotificationTimestamp('2026-11-25T14:30:00.000Z', true).length).toBeGreaterThan(4);
  });

  it('resolves notifications with valid task refs, missing refs, and deleted/inaccessible task UUIDs', () => {
    // 1. Valid UUID match
    const matchRes = resolveTaskForNotification(
      {
        title: 'New Task Assigned',
        message: 'Ref: dd45faf7-9737-45af-b6ed-f2f81cd95665',
      },
      [sampleTask]
    );
    expect(matchRes.hasReference).toBe(true);
    expect(matchRes.task?.id).toBe(sampleTask.id);

    // 2. Deleted or inaccessible task UUID -> hasReference: true, task: null
    const deletedRes = resolveTaskForNotification(
      {
        title: 'SLA Delayed Warning: Old Task',
        message: 'Ref: 11111111-2222-3333-4444-555555555555',
      },
      [sampleTask]
    );
    expect(deletedRes.hasReference).toBe(true);
    expect(deletedRes.referencedTaskId).toBe('11111111-2222-3333-4444-555555555555');
    expect(deletedRes.task).toBeNull();

    // 3. Generic notification without task reference
    const generalRes = resolveTaskForNotification(
      {
        title: 'System Maintenance Schedule',
        message: 'Planned backup tonight at 03:00 UTC.',
      },
      [sampleTask]
    );
    expect(generalRes.hasReference).toBe(false);
    expect(generalRes.task).toBeNull();
  });

  it('deduplicates overlapping realtime toast keys within TTL window', () => {
    const deduper = new RealtimeToastDeduplicator(5000);
    expect(deduper.shouldAllow('task-assign:abc:emp1', 1000)).toBe(true);
    expect(deduper.shouldAllow('task-assign:abc:emp1', 3000)).toBe(false);
    expect(deduper.shouldAllow('task-assign:abc:emp1', 6001)).toBe(true);
  });

  it('round-trips URL query filter state and clamps pagination when item counts shrink', () => {
    const search = buildSearchWithState('', 'my-tasks', {
      search: '201',
      status: 'assigned',
      priority: 'urgent',
      departmentId: 'dept-1',
      category: 'complaint',
      sentiment: 'negative',
      overdueOnly: true,
      viewMode: 'kanban',
      showCancelledColumn: true,
      tablePage: 3,
    });

    expect(parsePageFromSearch(search)).toBe('my-tasks');
    const parsed = parseTasksFiltersFromSearch(search);
    expect(parsed.search).toBe('201');
    expect(parsed.status).toBe('assigned');
    expect(parsed.priority).toBe('urgent');
    expect(parsed.category).toBe('complaint');
    expect(parsed.sentiment).toBe('negative');
    expect(parsed.overdueOnly).toBe(true);
    expect(parsed.viewMode).toBe('kanban');
    expect(parsed.showCancelledColumn).toBe(true);
    expect(parsed.tablePage).toBe(3);

    // Clamp page 4 down to page 2 when total items shrink to 12 with pageSize 8
    expect(clampPageNumber(4, 12, 8)).toBe(2);
    expect(clampPageNumber(3, 0, 8)).toBe(1);
  });
});
