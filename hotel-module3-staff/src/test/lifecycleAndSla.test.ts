import { describe, expect, it } from 'vitest';
import {
  computeCompletedAtForTransition,
  evaluateSlaState,
  formatSlaDurationLabel,
  getAllowedNextStatuses,
  getPriorityWeight,
  isOpenTaskStatus,
  isTaskOverdueOpen,
  isTerminalTaskStatus,
  isUnassignedOpenTask,
  isValidStatusTransition,
} from '../utils/taskLifecycle';

describe('Task Lifecycle, Priority Weights & SLA Utilities', () => {
  it('assigns exact priority weights (urgent=3, high=2, normal=1, low=1)', () => {
    expect(getPriorityWeight('urgent')).toBe(3);
    expect(getPriorityWeight('high')).toBe(2);
    expect(getPriorityWeight('normal')).toBe(1);
    expect(getPriorityWeight('low')).toBe(1);
    expect(getPriorityWeight(undefined)).toBe(1);
  });

  it('defines open, terminal, and unassigned-open task statuses consistently', () => {
    expect(isOpenTaskStatus('pending')).toBe(true);
    expect(isOpenTaskStatus('assigned')).toBe(true);
    expect(isOpenTaskStatus('in_progress')).toBe(true);
    expect(isOpenTaskStatus('completed')).toBe(false);
    expect(isOpenTaskStatus('cancelled')).toBe(false);

    expect(isTerminalTaskStatus('completed')).toBe(true);
    expect(isTerminalTaskStatus('cancelled')).toBe(true);
    expect(isTerminalTaskStatus('in_progress')).toBe(false);

    expect(isUnassignedOpenTask({ assignedEmployeeId: null, status: 'pending' })).toBe(true);
    expect(isUnassignedOpenTask({ assignedEmployeeId: 'emp-1', status: 'assigned' })).toBe(false);
    expect(isUnassignedOpenTask({ assignedEmployeeId: null, status: 'cancelled' })).toBe(false);
  });

  it('computes overdue open tasks dynamically as time passes and excludes closed tasks', () => {
    const dueIso = '2026-11-25T12:00:00.000Z';
    const beforeDue = new Date('2026-11-25T11:59:00.000Z').getTime();
    const atDue = new Date('2026-11-25T12:00:00.000Z').getTime();
    const afterDue = new Date('2026-11-25T12:05:00.000Z').getTime();

    expect(isTaskOverdueOpen(dueIso, 'assigned', beforeDue)).toBe(false);
    expect(isTaskOverdueOpen(dueIso, 'assigned', atDue)).toBe(true);
    expect(isTaskOverdueOpen(dueIso, 'in_progress', afterDue)).toBe(true);

    // Terminal statuses are never counted as overdue open
    expect(isTaskOverdueOpen(dueIso, 'completed', afterDue)).toBe(false);
    expect(isTaskOverdueOpen(dueIso, 'cancelled', afterDue)).toBe(false);

    // Null or invalid due_at is never falsely marked overdue
    expect(isTaskOverdueOpen(null, 'pending', afterDue)).toBe(false);
    expect(isTaskOverdueOpen('not-a-date', 'pending', afterDue)).toBe(false);
  });

  it('enforces valid forward, backward, and reopen transitions and role rules', () => {
    // Employee on assigned task
    expect(
      getAllowedNextStatuses('assigned', { isAdmin: false, hasAssignee: true })
    ).toEqual(['in_progress', 'cancelled']);

    // Backward transition from in_progress -> assigned when assignee exists
    expect(
      isValidStatusTransition('in_progress', 'assigned', {
        isAdmin: false,
        hasAssignee: true,
      })
    ).toBe(true);

    // Reopen transition from completed -> in_progress
    expect(
      isValidStatusTransition('completed', 'in_progress', {
        isAdmin: false,
        hasAssignee: true,
      })
    ).toBe(true);

    // Cancelled reopen is restricted to admin
    expect(
      isValidStatusTransition('cancelled', 'pending', {
        isAdmin: false,
        hasAssignee: false,
      })
    ).toBe(false);
    expect(
      isValidStatusTransition('cancelled', 'pending', {
        isAdmin: true,
        hasAssignee: false,
      })
    ).toBe(true);

    // Cannot move pending -> assigned without an assignee
    expect(
      isValidStatusTransition('pending', 'assigned', {
        isAdmin: true,
        hasAssignee: false,
      })
    ).toBe(false);
  });

  it('stamps completed_at on completion and clears it to null when reopened', () => {
    const fixedNow = '2026-11-25T15:00:00.000Z';
    expect(computeCompletedAtForTransition('completed', fixedNow)).toBe(fixedNow);
    expect(computeCompletedAtForTransition('in_progress', fixedNow)).toBeNull();
    expect(computeCompletedAtForTransition('assigned', fixedNow)).toBeNull();
    expect(computeCompletedAtForTransition('cancelled', fixedNow)).toBeNull();
  });

  it('formats SLA countdowns and overdue labels in both English and Arabic', () => {
    const createdAt = '2026-11-25T10:00:00.000Z';
    const dueAt = '2026-11-25T12:00:00.000Z';

    const remainingNow = new Date('2026-11-25T10:30:00.000Z').getTime();
    const enRem = evaluateSlaState(dueAt, createdAt, 'in_progress', remainingNow, false);
    const arRem = evaluateSlaState(dueAt, createdAt, 'in_progress', remainingNow, true);

    expect(enRem?.variant).toBe('green');
    expect(enRem?.label).toContain('1h 30m remaining');
    expect(arRem?.label).toContain('متبقي 1 س 30 د');

    const overdueNow = new Date('2026-11-25T13:15:00.000Z').getTime();
    const enOver = evaluateSlaState(dueAt, createdAt, 'assigned', overdueNow, false);
    const arOver = evaluateSlaState(dueAt, createdAt, 'assigned', overdueNow, true);

    expect(enOver?.variant).toBe('red');
    expect(enOver?.isOverdue).toBe(true);
    expect(enOver?.label).toContain('Overdue by 1h 15m');
    expect(arOver?.label).toContain('متأخرة بمقدار 1 س 15 د');

    // Terminal tasks or null dueAt return null
    expect(evaluateSlaState(dueAt, createdAt, 'completed', overdueNow, false)).toBeNull();
    expect(evaluateSlaState(null, createdAt, 'pending', overdueNow, true)).toBeNull();
    expect(formatSlaDurationLabel(26 * 3600 * 1000, true)).toBe('1 ي 2 س');
  });
});
