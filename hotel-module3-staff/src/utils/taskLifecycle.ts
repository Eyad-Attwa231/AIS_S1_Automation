import type { TaskPriority, TaskStatus } from '../types/task';

/**
 * Canonical Task Lifecycle, Priority Weights, and SLA Helpers for Module 3.
 */

export const OPEN_TASK_STATUSES: readonly TaskStatus[] = [
  'pending',
  'assigned',
  'in_progress',
] as const;

export const ACTIVE_ASSIGNED_STATUSES: readonly TaskStatus[] = [
  'assigned',
  'in_progress',
] as const;

export const TERMINAL_TASK_STATUSES: readonly TaskStatus[] = [
  'completed',
  'cancelled',
] as const;

export const PRIORITY_WEIGHTS: Record<TaskPriority, number> = {
  urgent: 3,
  high: 2,
  normal: 1,
  low: 1,
};

export function getPriorityWeight(priority: TaskPriority | string | null | undefined): number {
  const key = String(priority || 'normal').trim().toLowerCase() as TaskPriority;
  return PRIORITY_WEIGHTS[key] ?? 1;
}

export function isOpenTaskStatus(status: TaskStatus | string | null | undefined): boolean {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === 'pending' || normalized === 'assigned' || normalized === 'in_progress';
}

export function isTerminalTaskStatus(status: TaskStatus | string | null | undefined): boolean {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === 'completed' || normalized === 'cancelled';
}

export function isUnassignedOpenTask(task: {
  assignedEmployeeId?: string | null;
  status: TaskStatus | string;
}): boolean {
  return !task.assignedEmployeeId && isOpenTaskStatus(task.status);
}

/**
 * Returns true iff the task is in an open status (`pending`, `assigned`, or `in_progress`),
 * has a valid non-empty `dueAt` timestamp, and `dueMs <= nowMs`.
 * Completed and cancelled tasks are strictly excluded.
 */
export function isTaskOverdueOpen(
  dueAt: string | null | undefined,
  status: TaskStatus | string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!dueAt || isTerminalTaskStatus(status)) {
    return false;
  }
  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) {
    return false;
  }
  return dueMs <= nowMs;
}

export interface TransitionRuleOptions {
  isAdmin: boolean;
  hasAssignee: boolean;
}

/**
 * Returns the ordered list of valid target statuses from `currentStatus`
 * including forward progressions, approved backward transitions, and cancellation.
 */
export function getAllowedNextStatuses(
  currentStatus: TaskStatus,
  options: TransitionRuleOptions
): TaskStatus[] {
  const { isAdmin, hasAssignee } = options;

  switch (currentStatus) {
    case 'pending': {
      const next: TaskStatus[] = [];
      if (isAdmin && hasAssignee) next.push('assigned');
      next.push('in_progress', 'cancelled');
      return next;
    }
    case 'assigned': {
      const next: TaskStatus[] = ['in_progress'];
      if (isAdmin && !hasAssignee) next.push('pending');
      next.push('cancelled');
      return next;
    }
    case 'in_progress': {
      const next: TaskStatus[] = ['completed'];
      if (hasAssignee) {
        next.push('assigned');
      } else if (isAdmin) {
        next.push('pending');
      }
      next.push('cancelled');
      return next;
    }
    case 'completed': {
      // Approved reopen transition: completed -> in_progress (clears completed_at)
      const next: TaskStatus[] = ['in_progress'];
      if (isAdmin && hasAssignee) next.push('assigned');
      return next;
    }
    case 'cancelled': {
      // Only administrators may reopen a cancelled task
      if (!isAdmin) return [];
      return hasAssignee ? ['assigned', 'pending'] : ['pending'];
    }
    default:
      return [];
  }
}

export function isValidStatusTransition(
  fromStatus: TaskStatus,
  toStatus: TaskStatus,
  options: TransitionRuleOptions
): boolean {
  if (fromStatus === toStatus) return false;
  return getAllowedNextStatuses(fromStatus, options).includes(toStatus);
}

/**
 * Stamps `completed_at` when transitioning to `completed`, and clears it to `null`
 * whenever transitioning to any non-completed status.
 */
export function computeCompletedAtForTransition(
  nextStatus: TaskStatus,
  nowIso: string = new Date().toISOString()
): string | null {
  return nextStatus === 'completed' ? nowIso : null;
}

export function formatSlaDurationLabel(ms: number, isAr = false): string {
  const totalSeconds = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    if (hours > 0) {
      return isAr ? `${days} ي ${hours} س` : `${days}d ${hours}h`;
    }
    return isAr ? `${days} يوم` : `${days}d`;
  }

  if (hours > 0) {
    if (minutes > 0) {
      return isAr ? `${hours} س ${minutes} د` : `${hours}h ${minutes}m`;
    }
    return isAr ? `${hours} س` : `${hours}h`;
  }

  if (totalMinutes > 0) {
    return isAr ? `${totalMinutes} د` : `${totalMinutes}m`;
  }

  return isAr ? `${totalSeconds} ث` : `${totalSeconds}s`;
}

export type SlaBadgeVariant = 'green' | 'amber' | 'red';

export interface EvaluatedSlaState {
  variant: SlaBadgeVariant;
  isOverdue: boolean;
  isApproaching: boolean;
  remainingMs: number;
  label: string;
}

export function evaluateSlaState(
  dueAt: string | null | undefined,
  createdAt: string | null | undefined,
  status: TaskStatus | string | null | undefined,
  nowMs: number = Date.now(),
  isAr = false
): EvaluatedSlaState | null {
  if (!dueAt || isTerminalTaskStatus(status)) {
    return null;
  }

  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) {
    return null;
  }

  const createdMs = createdAt ? new Date(createdAt).getTime() : NaN;
  const remainingMs = dueMs - nowMs;

  if (remainingMs <= 0) {
    const duration = formatSlaDurationLabel(Math.abs(remainingMs), isAr);
    return {
      variant: 'red',
      isOverdue: true,
      isApproaching: false,
      remainingMs,
      label: isAr ? `⚠️ متأخرة بمقدار ${duration}` : `⚠️ Overdue by ${duration}`,
    };
  }

  const totalMs =
    !Number.isNaN(createdMs) && dueMs > createdMs ? dueMs - createdMs : remainingMs;
  const ratioRemaining = totalMs > 0 ? remainingMs / totalMs : 1;
  const isApproaching = ratioRemaining <= 0.5 || remainingMs <= 30 * 60 * 1000;
  const variant: SlaBadgeVariant = ratioRemaining > 0.5 ? 'green' : 'amber';
  const duration = formatSlaDurationLabel(remainingMs, isAr);

  return {
    variant,
    isOverdue: false,
    isApproaching,
    remainingMs,
    label: isAr ? `⏳ متبقي ${duration}` : `⏳ ${duration} remaining`,
  };
}
