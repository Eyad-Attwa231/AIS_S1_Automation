import type {
  Department,
  ShiftRecord,
  StaffMember,
  TaskItem,
  TaskLifecycleEvent,
} from '../types/module3';
import {
  getPriorityWeight,
  isOpenTaskStatus,
  isTaskOverdueOpen,
} from './taskLifecycle';
import { evaluateEmployeeShift, rankCandidatesForDepartment } from './shiftUtils';

/**
 * Deterministic Operational Analytics & AI Safeguard Utilities (Part 1 #6 & Part 2 A-E)
 *
 * Guarantees:
 * - All counts, SLA compliance rates, lead times, work times, aging buckets, and
 *   staffing observations are computed deterministically in TypeScript from authorized rows.
 * - Explicitly distinguishes Creation-to-Completion Lead Time from Active Work Time
 *   (`in_progress` -> `completed` via `task_events`).
 * - Never produces "best/worst employee" rankings or HR/disciplinary inferences.
 * - Sanitizes untrusted task text and validates structured AI outputs against schema + safety rules.
 */

export type AnalyticsWindowKey = 'today' | '7d' | '30d';

export const FORBIDDEN_HR_TERMS_RE =
  /\b(fire|firing|terminate|termination|dismiss|lay\s*off|pay\s*cut|dock\s*pay|salary\s*reduction|demote|demotion|disciplinary\s*action|punish)\b/i;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? ' ' : input[i];
  }
  return out;
}

export function sanitizeUntrustedTaskText(raw: string | null | undefined, maxLen = 220): string {
  if (!raw) return '';
  return stripControlChars(
    raw
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
      .replace(/\+?\d[\d\s()-]{7,}\d/g, '[REDACTED_PHONE]')
      .replace(/<\/?untrusted_task_data>/gi, '')
  )
    .trim()
    .slice(0, maxLen);
}

export function getWindowCutoffMs(windowKey: AnalyticsWindowKey, nowMs: number = Date.now()): number {
  const nowDate = new Date(nowMs);
  if (windowKey === 'today') {
    return new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
  }
  if (windowKey === '7d') {
    return nowMs - 7 * 24 * 60 * 60 * 1000;
  }
  return nowMs - 30 * 24 * 60 * 60 * 1000;
}

export interface DepartmentVolumeMetric {
  departmentId: string;
  departmentName: string;
  openCount: number;
  overdueOpenCount: number;
  completedInWindow: number;
  totalInWindow: number;
}

export interface SlaTrendBucket {
  dateKey: string; // YYYY-MM-DD in local display timezone
  label: string;
  evaluatedCount: number; // sample size n (completed tasks with valid due_at)
  compliantCount: number;
  complianceRatePct: number | null; // null when evaluatedCount === 0
}

export interface CategoryDistributionItem {
  category: string;
  count: number;
  negativeSentimentCount: number;
  sharePct: number;
}

export interface ResolutionTimeBreakdown {
  completedSampleSize: number;
  leadTimeSampleSize: number; // tasks with valid created_at and completed_at
  avgLeadTimeMs: number | null;
  medianLeadTimeMs: number | null;
  activeWorkSampleSize: number; // tasks with recorded in_progress -> completed audit timestamps
  avgActiveWorkMs: number | null;
}

export interface NeutralStaffThroughputRow {
  employeeId: string;
  employeeName: string;
  departmentName: string;
  isActive: boolean;
  shiftStatus: 'on_shift' | 'off_shift' | 'unscheduled';
  assignedOpenCount: number;
  inProgressCount: number;
  weightedWorkload: number;
  completedInWindow: number;
}

export interface OperationalAnalyticsSnapshot {
  windowKey: AnalyticsWindowKey;
  cutoffIso: string;
  evaluatedAtIso: string;
  displayTimeZone: string;
  departmentVolumes: DepartmentVolumeMetric[];
  slaTrend: SlaTrendBucket[];
  overallSlaEvaluated: number;
  overallSlaCompliant: number;
  overallSlaRatePct: number | null;
  categoryDistribution: CategoryDistributionItem[];
  linkedRequestTaskCount: number;
  unlinkedOperationalTaskCount: number;
  resolutionBreakdown: ResolutionTimeBreakdown;
  staffSummary: NeutralStaffThroughputRow[];
}

export function computeOperationalAnalytics(params: {
  tasks: TaskItem[];
  departments: Department[];
  staffList: StaffMember[];
  shifts: ShiftRecord[];
  auditEvents?: TaskLifecycleEvent[];
  windowKey: AnalyticsWindowKey;
  nowMs?: number;
  isAr?: boolean;
}): OperationalAnalyticsSnapshot {
  const {
    tasks,
    departments,
    staffList,
    shifts,
    auditEvents = [],
    windowKey,
    nowMs = Date.now(),
    isAr = false,
  } = params;

  const cutoffMs = getWindowCutoffMs(windowKey, nowMs);
  const displayTimeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  // Build active work start lookup from audit events (latest in_progress before completion)
  const inProgressStartByTask = new Map<string, number>();
  for (const ev of auditEvents) {
    if (String(ev.toStatus || '').toLowerCase() === 'in_progress') {
      const ts = new Date(ev.timestamp).getTime();
      if (!Number.isNaN(ts)) {
        const prev = inProgressStartByTask.get(ev.taskId);
        if (prev === undefined || ts < prev) {
          inProgressStartByTask.set(ev.taskId, ts);
        }
      }
    }
  }

  // 1. Department Volumes
  const deptMap = new Map<string, DepartmentVolumeMetric>();
  for (const d of departments) {
    deptMap.set(d.id, {
      departmentId: d.id,
      departmentName: d.name,
      openCount: 0,
      overdueOpenCount: 0,
      completedInWindow: 0,
      totalInWindow: 0,
    });
  }

  const leadTimesMs: number[] = [];
  const activeWorkTimesMs: number[] = [];
  let completedSampleSize = 0;
  let overallSlaEvaluated = 0;
  let overallSlaCompliant = 0;

  // Daily SLA trend buckets
  const bucketDays = windowKey === 'today' ? 1 : windowKey === '7d' ? 7 : 10;
  const stepDays = windowKey === '30d' ? 3 : 1;
  const trendBuckets: SlaTrendBucket[] = [];
  const bucketStarts: number[] = [];

  for (let i = bucketDays - 1; i >= 0; i--) {
    const endDay = new Date(nowMs - i * stepDays * 24 * 60 * 60 * 1000);
    const startOfBucket = new Date(
      endDay.getFullYear(),
      endDay.getMonth(),
      endDay.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
    bucketStarts.push(startOfBucket);
    const dateKey = `${endDay.getFullYear()}-${String(endDay.getMonth() + 1).padStart(2, '0')}-${String(
      endDay.getDate()
    ).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
    }).format(endDay);

    trendBuckets.push({
      dateKey,
      label,
      evaluatedCount: 0,
      compliantCount: 0,
      complianceRatePct: null,
    });
  }

  // Category & sentiment distribution
  const catCounts = new Map<string, { count: number; neg: number }>();
  let linkedRequestTaskCount = 0;
  let unlinkedOperationalTaskCount = 0;

  for (const t of tasks) {
    const deptKey = t.departmentId || t.departmentName || 'general';
    let deptEntry = deptMap.get(deptKey);
    if (!deptEntry) {
      deptEntry = {
        departmentId: deptKey,
        departmentName: t.departmentName || 'General Operations',
        openCount: 0,
        overdueOpenCount: 0,
        completedInWindow: 0,
        totalInWindow: 0,
      };
      deptMap.set(deptKey, deptEntry);
    }

    const createdMs = t.createdAt ? new Date(t.createdAt).getTime() : NaN;
    const completedMs = t.completedAt ? new Date(t.completedAt).getTime() : NaN;
    const dueMs = t.dueAt ? new Date(t.dueAt).getTime() : NaN;
    const relevantWindowMs = !Number.isNaN(completedMs) ? completedMs : createdMs;
    const inWindow = !Number.isNaN(relevantWindowMs) && relevantWindowMs >= cutoffMs;

    if (isOpenTaskStatus(t.status)) {
      deptEntry.openCount += 1;
      if (isTaskOverdueOpen(t.dueAt, t.status, nowMs)) {
        deptEntry.overdueOpenCount += 1;
      }
    }

    if (inWindow) {
      deptEntry.totalInWindow += 1;

      if (t.guestRequestId || t.requestCategory) {
        linkedRequestTaskCount += 1;
        const cat = (t.requestCategory || 'other').toLowerCase();
        const prev = catCounts.get(cat) ?? { count: 0, neg: 0 };
        prev.count += 1;
        if (String(t.sentiment || '').toLowerCase() === 'negative') {
          prev.neg += 1;
        }
        catCounts.set(cat, prev);
      } else {
        unlinkedOperationalTaskCount += 1;
      }
    }

    if (t.status === 'completed' && inWindow) {
      deptEntry.completedInWindow += 1;
      completedSampleSize += 1;

      if (!Number.isNaN(createdMs) && !Number.isNaN(completedMs) && completedMs >= createdMs) {
        leadTimesMs.push(completedMs - createdMs);
      }

      const workStartMs = inProgressStartByTask.get(t.id) ?? t.events?.find((ev) => String(ev.toStatus || '').toLowerCase() === 'in_progress')?.timestamp;
      const parsedWorkStart =
        typeof workStartMs === 'number'
          ? workStartMs
          : typeof workStartMs === 'string'
          ? new Date(workStartMs).getTime()
          : NaN;

      if (!Number.isNaN(parsedWorkStart) && !Number.isNaN(completedMs) && completedMs >= parsedWorkStart) {
        activeWorkTimesMs.push(completedMs - parsedWorkStart);
      }

      if (!Number.isNaN(dueMs) && !Number.isNaN(completedMs)) {
        overallSlaEvaluated += 1;
        const isCompliant = completedMs <= dueMs;
        if (isCompliant) overallSlaCompliant += 1;

        // Assign to matching trend bucket
        for (let b = bucketStarts.length - 1; b >= 0; b--) {
          if (completedMs >= bucketStarts[b]) {
            trendBuckets[b].evaluatedCount += 1;
            if (isCompliant) trendBuckets[b].compliantCount += 1;
            break;
          }
        }
      }
    }
  }

  for (const bucket of trendBuckets) {
    bucket.complianceRatePct =
      bucket.evaluatedCount > 0
        ? Math.round((bucket.compliantCount / bucket.evaluatedCount) * 100)
        : null;
  }

  const categoryDistribution: CategoryDistributionItem[] = Array.from(catCounts.entries())
    .map(([category, stats]) => ({
      category,
      count: stats.count,
      negativeSentimentCount: stats.neg,
      sharePct:
        linkedRequestTaskCount > 0
          ? Math.round((stats.count / linkedRequestTaskCount) * 100)
          : 0,
    }))
    .sort((a, b) => b.count - a.count);

  leadTimesMs.sort((a, b) => a - b);
  const avgLeadTimeMs =
    leadTimesMs.length > 0
      ? leadTimesMs.reduce((acc, v) => acc + v, 0) / leadTimesMs.length
      : null;
  const medianLeadTimeMs =
    leadTimesMs.length > 0
      ? leadTimesMs[Math.floor(leadTimesMs.length / 2)]
      : null;
  const avgActiveWorkMs =
    activeWorkTimesMs.length > 0
      ? activeWorkTimesMs.reduce((acc, v) => acc + v, 0) / activeWorkTimesMs.length
      : null;

  // Neutral alphabetical staff workload & throughput summary (no best/worst ranking)
  const staffSummary: NeutralStaffThroughputRow[] = [...staffList]
    .sort((a, b) => (a.departmentName || '').localeCompare(b.departmentName || '') || a.name.localeCompare(b.name))
    .map((s) => {
      const shiftEval = evaluateEmployeeShift(s.id, shifts, nowMs);
      let assignedOpenCount = 0;
      let inProgressCount = 0;
      let weightedWorkload = 0;
      let completedInWindow = 0;

      for (const t of tasks) {
        if (t.assignedEmployeeId !== s.id) continue;
        if (t.status === 'assigned') {
          assignedOpenCount += 1;
          weightedWorkload += getPriorityWeight(t.priority);
        } else if (t.status === 'in_progress') {
          inProgressCount += 1;
          weightedWorkload += getPriorityWeight(t.priority);
        } else if (t.status === 'completed') {
          const cMs = t.completedAt ? new Date(t.completedAt).getTime() : NaN;
          if (!Number.isNaN(cMs) && cMs >= cutoffMs) {
            completedInWindow += 1;
          }
        }
      }

      return {
        employeeId: s.id,
        employeeName: s.name,
        departmentName: s.departmentName || 'General Operations',
        isActive: s.isActive,
        shiftStatus: shiftEval.status,
        assignedOpenCount,
        inProgressCount,
        weightedWorkload,
        completedInWindow,
      };
    });

  return {
    windowKey,
    cutoffIso: new Date(cutoffMs).toISOString(),
    evaluatedAtIso: new Date(nowMs).toISOString(),
    displayTimeZone,
    departmentVolumes: Array.from(deptMap.values()).sort(
      (a, b) => b.openCount + b.completedInWindow - (a.openCount + a.completedInWindow)
    ),
    slaTrend: trendBuckets,
    overallSlaEvaluated,
    overallSlaCompliant,
    overallSlaRatePct:
      overallSlaEvaluated > 0
        ? Math.round((overallSlaCompliant / overallSlaEvaluated) * 100)
        : null,
    categoryDistribution,
    linkedRequestTaskCount,
    unlinkedOperationalTaskCount,
    resolutionBreakdown: {
      completedSampleSize,
      leadTimeSampleSize: leadTimesMs.length,
      avgLeadTimeMs,
      medianLeadTimeMs,
      activeWorkSampleSize: activeWorkTimesMs.length,
      avgActiveWorkMs,
    },
    staffSummary,
  };
}

// ------------------------------------------------------------------------------
// Deterministic Insights, Draft Reassignments & AI Schema Validation (Part 2)
// ------------------------------------------------------------------------------

export interface DraftReassignmentSuggestion {
  taskId: string;
  taskNumber: string;
  taskTitle: string;
  departmentName: string;
  fromEmployeeId: string | null;
  fromEmployeeName: string;
  suggestedEmployeeId: string;
  suggestedEmployeeName: string;
  suggestedOnShift: boolean;
  reasonEn: string;
  reasonAr: string;
}

export interface AttentionItem {
  severity: 'critical' | 'warning' | 'info';
  titleEn: string;
  titleAr: string;
  detailEn: string;
  detailAr: string;
  taskRefs: string[];
}

export interface DeterministicOperationalInsights {
  evaluatedAtIso: string;
  dataWindowLabelEn: string;
  dataWindowLabelAr: string;
  totalEvaluatedTasks: number;
  openCount: number;
  unassignedPendingCount: number;
  overdueOpenCount: number;
  approachingSlaCount: number; // rule-based threshold <= 30m remaining
  agingBuckets: {
    under1h: number;
    oneTo4h: number;
    fourTo24h: number;
    over24h: number;
  };
  attentionNow: AttentionItem[];
  repeatedThemes: Array<{
    theme: string;
    count: number;
    negativeCount: number;
    sampleTaskRefs: string[];
  }>;
  coverageObservations: Array<{
    departmentName: string;
    openTasks: number;
    activeStaff: number;
    onShiftStaff: number;
    status: 'covered' | 'unscheduled_shifts' | 'understaffed';
  }>;
  draftReassignments: DraftReassignmentSuggestion[];
}

export function buildDeterministicOperationalInsights(params: {
  tasks: TaskItem[];
  departments: Department[];
  staffList: StaffMember[];
  shifts: ShiftRecord[];
  nowMs?: number;
}): DeterministicOperationalInsights {
  const { tasks, departments, staffList, shifts, nowMs = Date.now() } = params;

  const openTasks = tasks.filter((t) => isOpenTaskStatus(t.status));
  const unassignedPending = openTasks.filter((t) => !t.assignedEmployeeId && t.status === 'pending');
  const overdueOpen = openTasks.filter((t) => isTaskOverdueOpen(t.dueAt, t.status, nowMs));
  const approachingSla = openTasks.filter((t) => {
    if (!t.dueAt) return false;
    const dueMs = new Date(t.dueAt).getTime();
    if (Number.isNaN(dueMs)) return false;
    const rem = dueMs - nowMs;
    return rem > 0 && rem <= 30 * 60 * 1000;
  });

  const agingBuckets = { under1h: 0, oneTo4h: 0, fourTo24h: 0, over24h: 0 };
  for (const t of openTasks) {
    const createdMs = new Date(t.createdAt).getTime();
    const ageHours = Number.isNaN(createdMs) ? 0 : Math.max(0, (nowMs - createdMs) / 3_600_000);
    if (ageHours < 1) agingBuckets.under1h += 1;
    else if (ageHours < 4) agingBuckets.oneTo4h += 1;
    else if (ageHours < 24) agingBuckets.fourTo24h += 1;
    else agingBuckets.over24h += 1;
  }

  // Attention Now (evidence-backed)
  const attentionNow: AttentionItem[] = [];
  if (overdueOpen.length > 0) {
    attentionNow.push({
      severity: 'critical',
      titleEn: `${overdueOpen.length} open task(s) past SLA deadline`,
      titleAr: `${overdueOpen.length} مهمة مفتوحة تجاوزت موعد استحقاق الـ SLA`,
      detailEn: 'Rule-based SLA breach threshold triggered (due_at <= now on open tasks).',
      detailAr: 'تم رصد تجاوز فعلي لقاعدة مهلة الـ SLA للمهام غير المكتملة.',
      taskRefs: overdueOpen.slice(0, 5).map((t) => t.taskNumber),
    });
  }

  if (approachingSla.length > 0) {
    attentionNow.push({
      severity: 'warning',
      titleEn: `${approachingSla.length} open task(s) within 30m of SLA deadline (Rule-Based Warning)`,
      titleAr: `${approachingSla.length} مهمة مفتوحة يتبقى لها أقل من 30 دقيقة على الـ SLA (تنبيه قواعدي)`,
      detailEn: 'Rule-based threshold warning (<= 30 minutes remaining), not a statistical prediction.',
      detailAr: 'تنبيه مبني على قاعدة زمنية محددة (أقل من 30 دقيقة متبقية) وليس تنبؤاً إحصائياً.',
      taskRefs: approachingSla.slice(0, 5).map((t) => t.taskNumber),
    });
  }

  if (unassignedPending.length > 0) {
    attentionNow.push({
      severity: 'warning',
      titleEn: `${unassignedPending.length} pending task(s) awaiting assignment`,
      titleAr: `${unassignedPending.length} مهمة معلقة بانتظار الإسناد`,
      detailEn: 'Review in Task Assignment or run Shift-Aware Auto-Assign Pending.',
      detailAr: 'يرجى مراجعتها في شاشة الإسناد أو تشغيل الإسناد التلقائي المراعي للورديات.',
      taskRefs: unassignedPending.slice(0, 5).map((t) => t.taskNumber),
    });
  }

  // Repeated themes from Module 2 category / keywords
  const themeMap = new Map<string, { count: number; negativeCount: number; refs: string[] }>();
  for (const t of tasks) {
    const text = `${t.title} ${t.aiSummary || ''} ${t.requestCategory || ''}`.toLowerCase();
    let theme = t.requestCategory ? `M2: ${t.requestCategory}` : 'Operational';
    if (/ac|air condition|تكييف/.test(text)) theme = 'HVAC / Air Conditioning';
    else if (/tv|television|تلفزيون|شاشة/.test(text)) theme = 'In-Room TV / Display';
    else if (/towel|فوط|مناشف/.test(text)) theme = 'Towels & Linen Replenishment';
    else if (/leak|tap|water|سباكة|حنفية|مياه/.test(text)) theme = 'Plumbing & Water Fixtures';
    else if (/clean|cockroach|تنظيف|صراصير/.test(text)) theme = 'Room Hygiene & Housekeeping';

    const entry = themeMap.get(theme) ?? { count: 0, negativeCount: 0, refs: [] };
    entry.count += 1;
    if (String(t.sentiment || '').toLowerCase() === 'negative') entry.negativeCount += 1;
    if (entry.refs.length < 4) entry.refs.push(t.taskNumber);
    themeMap.set(theme, entry);
  }

  const repeatedThemes = Array.from(themeMap.entries())
    .filter(([, v]) => v.count >= 2)
    .map(([theme, v]) => ({
      theme,
      count: v.count,
      negativeCount: v.negativeCount,
      sampleTaskRefs: v.refs,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Coverage observations
  const coverageObservations = departments.map((d) => {
    const deptOpen = openTasks.filter((t) => t.departmentId === d.id).length;
    const deptActiveStaff = staffList.filter((s) => s.isActive && s.departmentId === d.id);
    const onShiftStaff = deptActiveStaff.filter(
      (s) => evaluateEmployeeShift(s.id, shifts, nowMs).status === 'on_shift'
    ).length;

    let status: 'covered' | 'unscheduled_shifts' | 'understaffed' = 'covered';
    if (deptOpen > 0 && deptActiveStaff.length === 0) {
      status = 'understaffed';
    } else if (shifts.length === 0 && deptOpen > 0) {
      status = 'unscheduled_shifts';
    } else if (shifts.length > 0 && deptOpen > 0 && onShiftStaff === 0) {
      status = 'understaffed';
    }

    return {
      departmentName: d.name,
      openTasks: deptOpen,
      activeStaff: deptActiveStaff.length,
      onShiftStaff,
      status,
    };
  });

  // Draft human-confirmed reassignment suggestions (overdue assigned tasks or overloaded staff >= 3 weighted difference)
  const workloads = staffList
    .filter((s) => s.isActive)
    .map((emp) => {
      const empOpen = openTasks.filter(
        (t) => t.assignedEmployeeId === emp.id && (t.status === 'assigned' || t.status === 'in_progress')
      );
      return {
        employee: emp,
        activeTasksCount: empOpen.length,
        workloadScore: empOpen.reduce((sum, t) => sum + getPriorityWeight(t.priority), 0),
      };
    });

  const draftReassignments: DraftReassignmentSuggestion[] = [];
  for (const t of openTasks) {
    if (draftReassignments.length >= 4) break;
    if (t.status !== 'assigned') continue; // Do not suggest interrupting in_progress work unless human chooses

    const pool = rankCandidatesForDepartment(workloads, shifts, t.departmentId, nowMs);
    const best = pool.recommendedCandidate;
    if (!best || best.employee.id === t.assignedEmployeeId) continue;

    const currentAssigneeLoad = workloads.find((w) => w.employee.id === t.assignedEmployeeId);
    const isTaskOverdue = isTaskOverdueOpen(t.dueAt, t.status, nowMs);
    const loadGap = (currentAssigneeLoad?.workloadScore ?? 0) - best.workloadScore;

    if (isTaskOverdue || loadGap >= 3) {
      draftReassignments.push({
        taskId: t.id,
        taskNumber: t.taskNumber,
        taskTitle: t.title,
        departmentName: t.departmentName,
        fromEmployeeId: t.assignedEmployeeId ?? null,
        fromEmployeeName: t.assignedTo?.name || 'Current Assignee',
        suggestedEmployeeId: best.employee.id,
        suggestedEmployeeName: best.employee.name,
        suggestedOnShift: best.shiftStatus === 'on_shift',
        reasonEn: isTaskOverdue
          ? `Task is overdue in 'assigned' status; ${best.employee.name} has lower weighted load (${best.workloadScore}).`
          : `Workload imbalance (${currentAssigneeLoad?.workloadScore ?? 0} vs ${best.workloadScore} weighted points).`,
        reasonAr: isTaskOverdue
          ? `المهمة متأخرة في حالة تم الإسناد؛ الموظف ${best.employee.name} لديه عبء موزون أقل (${best.workloadScore}).`
          : `توازن عبء العمل (${currentAssigneeLoad?.workloadScore ?? 0} مقابل ${best.workloadScore} نقطة موزونة).`,
      });
    }
  }

  return {
    evaluatedAtIso: new Date(nowMs).toISOString(),
    dataWindowLabelEn: `Current authorized dataset (${tasks.length} tasks)`,
    dataWindowLabelAr: `البيانات المصرح بها حالياً (${tasks.length} مهمة)`,
    totalEvaluatedTasks: tasks.length,
    openCount: openTasks.length,
    unassignedPendingCount: unassignedPending.length,
    overdueOpenCount: overdueOpen.length,
    approachingSlaCount: approachingSla.length,
    agingBuckets,
    attentionNow,
    repeatedThemes,
    coverageObservations,
    draftReassignments,
  };
}

export function buildTaskResolutionChecklist(task: TaskItem, isAr = false): string[] {
  const text = `${task.title} ${task.description} ${task.requestCategory || ''}`.toLowerCase();

  if (/ac|air condition|تكييف/.test(text)) {
    return isAr
      ? [
          'فحص إعدادات الثرموستات وقواطع الكهرباء الخاصة بوحدة التكييف في الغرفة.',
          'فحص الفلاتر وتدفق الهواء البارد والتأكد من عدم وجود تسريب مياه.',
          'توثيق القراءة النهائية في الملاحظات الداخلية وتحديث الحالة إلى مكتملة.',
        ]
      : [
          'Inspect room thermostat settings and HVAC circuit breaker.',
          'Check air filter cleanliness, airflow temperature, and condensate drain.',
          'Log resolution details in internal staff notes before marking completed.',
        ];
  }

  if (/tv|television|تلفزيون|شاشة/.test(text)) {
    return isAr
      ? [
          'فحص كابل الطاقة وكابل الإشارة/HDMI وإعدادات مصدر الإدخال على الشاشة.',
          'التحقق من بطاريات واستجابة جهاز التحكم عن بُعد.',
          'اختبار وضوح الصورة والصوت وتأكيد الحل.',
        ]
      : [
          'Verify TV power supply, HDMI/signal cable seating, and input source.',
          'Test remote control batteries and pairing.',
          'Confirm picture/audio quality and update task status.',
        ];
  }

  if (/towel|clean|sheet|housekeeping|فوط|مناشف|تنظيف|صراصير/.test(text)) {
    return isAr
      ? [
          'تجهيز المستلزمات المطلوبة (المناشف / أدوات التنظيف المعتمدة) وفق معايير القسم.',
          'طرق الباب وفق بروتوكول الخصوصية وتسليم الخدمة أو تنفيذ المعالجة.',
          'التأكد من مطابقة الغرفة لمعايير الجودة وتحديث حالة المهمة.',
        ]
      : [
          'Prepare requested fresh linens/cleaning supplies per housekeeping protocol.',
          'Follow guest-privacy knock procedure and complete room service.',
          'Verify room readiness and update task status to completed.',
        ];
  }

  return isAr
    ? [
        'مراجعة تفاصيل المهمة وملخص تصنيف الذكاء الاصطناعي من موديول 2.',
        'التحقق الميداني وتنفيذ الإجراء المطلوب ضمن مهلة الـ SLA.',
        'تسجيل أي ملاحظات تشغيلية للفريق في قسم الملاحظات الداخلية ثم إغلاق المهمة.',
      ]
    : [
        'Review task details and linked Module 2 classification context.',
        'Carry out on-site resolution within the target SLA window.',
        'Record operational handover details in internal staff notes and mark completed.',
      ];
}

export interface ValidatedAiExplanation {
  executiveSummary: string;
  attentionNow: string[];
  observations: Array<{
    kind: 'fact' | 'suggestion' | 'uncertainty';
    text: string;
    evidenceRefs: string[];
  }>;
  suggestedChecklist: string[];
  uncertaintyNotes: string[];
}

export function validateAiExplanationSchema(raw: unknown): ValidatedAiExplanation | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.executiveSummary !== 'string' || !obj.executiveSummary.trim()) {
    return null;
  }

  const serialized = JSON.stringify(obj);
  if (FORBIDDEN_HR_TERMS_RE.test(serialized)) {
    return null;
  }

  const cleanList = (val: unknown, max = 8): string[] =>
    Array.isArray(val)
      ? val
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, max)
          .map((s) => s.trim())
      : [];

  const observations: ValidatedAiExplanation['observations'] = [];
  if (Array.isArray(obj.observations)) {
    for (const item of obj.observations.slice(0, 8)) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const kind =
        entry.kind === 'fact' || entry.kind === 'suggestion' || entry.kind === 'uncertainty'
          ? entry.kind
          : 'suggestion';
      if (typeof entry.text !== 'string' || !entry.text.trim()) continue;
      observations.push({
        kind,
        text: entry.text.trim(),
        evidenceRefs: cleanList(entry.evidenceRefs, 6),
      });
    }
  }

  return {
    executiveSummary: obj.executiveSummary.trim(),
    attentionNow: cleanList(obj.attentionNow, 6),
    observations,
    suggestedChecklist: cleanList(obj.suggestedChecklist, 8),
    uncertaintyNotes: cleanList(obj.uncertaintyNotes, 5),
  };
}
