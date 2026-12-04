import type {
  EmployeeShiftAvailability,
  ShiftRecord,
  StaffMember,
  TaskItem,
} from '../types/module3';
import { ACTIVE_ASSIGNED_STATUSES, getPriorityWeight } from './taskLifecycle';

/**
 * Shift-Aware Staff Evaluation & Assignment Eligibility Rules (Module 4 -> Module 3)
 *
 * Timezone & Boundary Rules:
 * - Module 4 stores `start_time` and `end_time` as ISO-8601 `timestamptz` (UTC in Postgres)
 *   with `CHECK (end_time > start_time)`.
 * - Active shift membership uses the half-open interval `[startMs, endMs)`
 *   (`startMs <= nowMs && nowMs < endMs`), which handles overnight shifts across midnight
 *   cleanly and prevents double-counting at exact shift-handover boundaries.
 * - Off-duty staff (`isActive === false`) are NEVER eligible for automatic or manual assignment.
 */

export interface ShiftEvaluation {
  status: EmployeeShiftAvailability;
  currentShift: ShiftRecord | null;
  nextShift: ShiftRecord | null;
}

export function evaluateEmployeeShift(
  employeeId: string,
  shifts: ShiftRecord[],
  nowMs: number = Date.now()
): ShiftEvaluation {
  if (!shifts || shifts.length === 0) {
    return {
      status: 'unscheduled',
      currentShift: null,
      nextShift: null,
    };
  }

  const empShifts = shifts.filter((s) => s.employeeId === employeeId);
  if (empShifts.length === 0) {
    return {
      status: 'unscheduled',
      currentShift: null,
      nextShift: null,
    };
  }

  let currentShift: ShiftRecord | null = null;
  let nextShift: ShiftRecord | null = null;
  let earliestNextStart = Number.POSITIVE_INFINITY;

  for (const s of empShifts) {
    const startMs = new Date(s.startTime).getTime();
    const endMs = new Date(s.endTime).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      continue;
    }

    if (startMs <= nowMs && nowMs < endMs) {
      if (!currentShift || endMs > new Date(currentShift.endTime).getTime()) {
        currentShift = s;
      }
    } else if (startMs > nowMs && startMs < earliestNextStart) {
      earliestNextStart = startMs;
      nextShift = s;
    }
  }

  return {
    status: currentShift ? 'on_shift' : 'off_shift',
    currentShift,
    nextShift,
  };
}

export function formatShiftWindow(
  shift: ShiftRecord | null | undefined,
  isAr = false
): string {
  if (!shift) return '';
  const start = new Date(shift.startTime);
  const end = new Date(shift.endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '';
  }

  const locale = isAr ? 'ar-EG' : 'en-US';
  const timeFmt = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  const crossesDate = start.toDateString() !== end.toDateString();
  if (crossesDate) {
    const dateTimeFmt = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${dateTimeFmt.format(start)} → ${dateTimeFmt.format(end)}`;
  }

  return `${timeFmt.format(start)} → ${timeFmt.format(end)}`;
}

export interface RankedAssignmentCandidate {
  employee: StaffMember;
  activeTasksCount: number;
  workloadScore: number;
  shiftStatus: EmployeeShiftAvailability;
  currentShift: ShiftRecord | null;
  nextShift: ShiftRecord | null;
  isSameDepartment: boolean;
  tier: 'on_shift_dept' | 'unscheduled_dept' | 'off_shift_dept';
}

export interface AssignmentCandidatePool {
  hasGlobalShiftData: boolean;
  eligibleCandidates: RankedAssignmentCandidate[];
  recommendedCandidate: RankedAssignmentCandidate | null;
  policyNotice: {
    variant: 'on_shift' | 'no_shift_data' | 'fallback_off_shift' | 'no_eligible_staff';
    messageEn: string;
    messageAr: string;
  };
}

export function computeEmployeeWorkloadsAndShifts(
  employees: StaffMember[],
  tasks: Array<Pick<TaskItem, 'assignedEmployeeId' | 'status' | 'priority'>>,
  shifts: ShiftRecord[],
  nowMs: number = Date.now()
): Array<{
  employee: StaffMember;
  activeTasksCount: number;
  workloadScore: number;
}> {
  const activeCountMap = new Map<string, number>();
  const scoreMap = new Map<string, number>();

  for (const t of tasks) {
    const empId = t.assignedEmployeeId;
    if (!empId) continue;
    const st = String(t.status || '').toLowerCase();
    if (!(ACTIVE_ASSIGNED_STATUSES as readonly string[]).includes(st)) continue;

    activeCountMap.set(empId, (activeCountMap.get(empId) ?? 0) + 1);
    scoreMap.set(empId, (scoreMap.get(empId) ?? 0) + getPriorityWeight(t.priority));
  }

  return employees
    .filter((e) => e.isActive)
    .map((emp) => {
      const activeTasksCount = activeCountMap.get(emp.id) ?? emp.activeTasksCount ?? 0;
      const workloadScore = scoreMap.get(emp.id) ?? emp.workloadScore ?? activeTasksCount;
      const shiftEval = evaluateEmployeeShift(emp.id, shifts, nowMs);

      const enriched: StaffMember = {
        ...emp,
        activeTasksCount,
        workloadScore,
        shiftStatus: shiftEval.status,
        currentShift: shiftEval.currentShift,
        nextShift: shiftEval.nextShift,
      };

      return {
        employee: enriched,
        activeTasksCount,
        workloadScore,
      };
    });
}

/**
 * Ranks eligible staff for a task in `departmentId`.
 * - Strictly excludes off-duty (`!isActive`) employees.
 * - Scopes to `departmentId` when provided.
 * - Prefers `on_shift` > `unscheduled` > `off_shift`, then lowest `workloadScore`,
 *   lowest `activeTasksCount`, and deterministic `employee.id`.
 */
export function rankCandidatesForDepartment(
  workloads: Array<{
    employee: StaffMember;
    activeTasksCount: number;
    workloadScore: number;
  }>,
  shifts: ShiftRecord[],
  departmentId?: string | null,
  nowMs: number = Date.now()
): AssignmentCandidatePool {
  const hasGlobalShiftData = shifts.length > 0;

  const deptActive = workloads.filter(
    (w) =>
      w.employee.isActive &&
      (!departmentId || w.employee.departmentId === departmentId)
  );

  if (deptActive.length === 0) {
    return {
      hasGlobalShiftData,
      eligibleCandidates: [],
      recommendedCandidate: null,
      policyNotice: {
        variant: 'no_eligible_staff',
        messageEn:
          'No active on-duty staff exist in this department. Task remains pending for admin escalation; off-duty staff are never silently assigned.',
        messageAr:
          'لا يوجد موظفون نشطون (On Duty) في هذا القسم حالياً. تبقى المهمة في حالة انتظار لتصعيد الإدارة ولا يتم إسناد الموظفين خارج الخدمة.',
      },
    };
  }

  const ranked: RankedAssignmentCandidate[] = deptActive.map((w) => {
    const shiftEval = evaluateEmployeeShift(w.employee.id, shifts, nowMs);
    const tier: RankedAssignmentCandidate['tier'] =
      shiftEval.status === 'on_shift'
        ? 'on_shift_dept'
        : shiftEval.status === 'unscheduled'
        ? 'unscheduled_dept'
        : 'off_shift_dept';

    return {
      employee: {
        ...w.employee,
        shiftStatus: shiftEval.status,
        currentShift: shiftEval.currentShift,
        nextShift: shiftEval.nextShift,
        activeTasksCount: w.activeTasksCount,
        workloadScore: w.workloadScore,
      },
      activeTasksCount: w.activeTasksCount,
      workloadScore: w.workloadScore,
      shiftStatus: shiftEval.status,
      currentShift: shiftEval.currentShift,
      nextShift: shiftEval.nextShift,
      isSameDepartment: !departmentId || w.employee.departmentId === departmentId,
      tier,
    };
  });

  const tierRank: Record<RankedAssignmentCandidate['tier'], number> = {
    on_shift_dept: 0,
    unscheduled_dept: 1,
    off_shift_dept: 2,
  };

  ranked.sort((a, b) => {
    if (tierRank[a.tier] !== tierRank[b.tier]) {
      return tierRank[a.tier] - tierRank[b.tier];
    }
    if (a.workloadScore !== b.workloadScore) {
      return a.workloadScore - b.workloadScore;
    }
    if (a.activeTasksCount !== b.activeTasksCount) {
      return a.activeTasksCount - b.activeTasksCount;
    }
    return a.employee.id.localeCompare(b.employee.id);
  });

  const top = ranked[0];
  let policyNotice: AssignmentCandidatePool['policyNotice'];

  if (top.shiftStatus === 'on_shift') {
    policyNotice = {
      variant: 'on_shift',
      messageEn:
        'Shift-aware match: recommending active department staff currently on shift with the lowest priority-weighted workload.',
      messageAr:
        'تطابق الورديات النشطة: تم ترشيح موظف القسم الموجود في وردية حالياً والأقل عبئاً موزوناً بالأولوية.',
    };
  } else if (!hasGlobalShiftData || top.shiftStatus === 'unscheduled') {
    policyNotice = {
      variant: 'no_shift_data',
      messageEn:
        'No active Module 4 shift records found for this department; falling back to active on-duty department staff with lowest weighted workload.',
      messageAr:
        'لا توجد سجلات ورديات نشطة من موديول 4 لهذا القسم؛ تم الاعتماد على الموظفين النشطين (On Duty) الأقل عبئاً في القسم.',
    };
  } else {
    policyNotice = {
      variant: 'fallback_off_shift',
      messageEn:
        'Warning: No department staff are inside a scheduled shift window right now. Showing active on-duty staff outside scheduled shift hours for explicit review.',
      messageAr:
        'تنبيه: لا يوجد موظف داخل نافذة وردية مجدولة حالياً في هذا القسم. يظهر الموظفون النشطون لمراجعتك الصريحة.',
    };
  }

  return {
    hasGlobalShiftData,
    eligibleCandidates: ranked,
    recommendedCandidate: top,
    policyNotice,
  };
}
