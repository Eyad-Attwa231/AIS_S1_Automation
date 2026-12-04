import { describe, expect, it } from 'vitest';
import {
  computeEmployeeWorkloadsAndShifts,
  evaluateEmployeeShift,
  rankCandidatesForDepartment,
} from '../utils/shiftUtils';
import type { ShiftRecord, StaffMember } from '../types/module3';

const makeStaff = (overrides: Partial<StaffMember>): StaffMember => ({
  id: 'emp-1',
  profileId: 'prof-1',
  name: 'Staff One',
  role: 'Technician',
  departmentId: 'dept-maint',
  departmentName: 'Maintenance',
  isActive: true,
  isOnDuty: true,
  ...overrides,
});

describe('Module 4 Shift-Aware Eligibility & Priority-Weighted Assignment', () => {
  it('handles day shifts, overnight shifts across midnight, and exact handover boundaries [start, end)', () => {
    const overnightShifts: ShiftRecord[] = [
      {
        id: 'sh-night',
        employeeId: 'emp-night',
        startTime: '2026-11-25T22:00:00.000Z',
        endTime: '2026-11-26T06:00:00.000Z',
      },
    ];

    // Inside overnight shift after midnight (02:30 UTC)
    const midNightMs = new Date('2026-11-26T02:30:00.000Z').getTime();
    expect(evaluateEmployeeShift('emp-night', overnightShifts, midNightMs).status).toBe(
      'on_shift'
    );

    // Exact start boundary -> on_shift
    const exactStartMs = new Date('2026-11-25T22:00:00.000Z').getTime();
    expect(evaluateEmployeeShift('emp-night', overnightShifts, exactStartMs).status).toBe(
      'on_shift'
    );

    // Exact end boundary -> off_shift (prevents double-counting at shift handover)
    const exactEndMs = new Date('2026-11-26T06:00:00.000Z').getTime();
    expect(evaluateEmployeeShift('emp-night', overnightShifts, exactEndMs).status).toBe(
      'off_shift'
    );

    // Empty shift schedule -> unscheduled
    expect(evaluateEmployeeShift('emp-night', [], midNightMs).status).toBe('unscheduled');
  });

  it('computes priority-weighted workloads (urgent=3, high=2, normal/low=1) and filters inactive staff', () => {
    const employees: StaffMember[] = [
      makeStaff({ id: 'emp-a', name: 'Ahmed' }),
      makeStaff({ id: 'emp-b', name: 'Mona' }),
      makeStaff({ id: 'emp-off', name: 'Off Duty', isActive: false }),
    ];

    const tasks = [
      { assignedEmployeeId: 'emp-a', status: 'assigned' as const, priority: 'urgent' as const }, // 3
      { assignedEmployeeId: 'emp-b', status: 'in_progress' as const, priority: 'normal' as const }, // 1
      { assignedEmployeeId: 'emp-b', status: 'assigned' as const, priority: 'low' as const }, // 1
      { assignedEmployeeId: 'emp-a', status: 'completed' as const, priority: 'urgent' as const }, // ignored
    ];

    const workloads = computeEmployeeWorkloadsAndShifts(employees, tasks, []);
    expect(workloads).toHaveLength(2); // Off-duty excluded

    const ahmed = workloads.find((w) => w.employee.id === 'emp-a')!;
    const mona = workloads.find((w) => w.employee.id === 'emp-b')!;

    expect(ahmed.activeTasksCount).toBe(1);
    expect(ahmed.workloadScore).toBe(3);

    expect(mona.activeTasksCount).toBe(2);
    expect(mona.workloadScore).toBe(2); // 2 normal/low tasks (2 pts) < 1 urgent task (3 pts)
  });

  it('prefers on-shift department staff, falls back visibly when shifts are missing, and never assigns off-duty staff', () => {
    const nowMs = new Date('2026-11-25T14:00:00.000Z').getTime();
    const shifts: ShiftRecord[] = [
      {
        id: 'sh-1',
        employeeId: 'emp-on',
        startTime: '2026-11-25T10:00:00.000Z',
        endTime: '2026-11-25T18:00:00.000Z',
      },
      {
        id: 'sh-2',
        employeeId: 'emp-offshift',
        startTime: '2026-11-25T18:00:00.000Z',
        endTime: '2026-11-26T02:00:00.000Z',
      },
    ];

    const workloads = [
      {
        employee: makeStaff({ id: 'emp-offshift', name: 'Off Shift Tech' }),
        activeTasksCount: 0,
        workloadScore: 0,
      },
      {
        employee: makeStaff({ id: 'emp-on', name: 'On Shift Tech' }),
        activeTasksCount: 1,
        workloadScore: 2,
      },
      {
        employee: makeStaff({
          id: 'emp-inactive',
          name: 'Inactive Tech',
          isActive: false,
        }),
        activeTasksCount: 0,
        workloadScore: 0,
      },
    ];

    const pool = rankCandidatesForDepartment(workloads, shifts, 'dept-maint', nowMs);
    expect(pool.recommendedCandidate?.employee.id).toBe('emp-on');
    expect(pool.policyNotice.variant).toBe('on_shift');
    expect(pool.eligibleCandidates.some((c) => c.employee.id === 'emp-inactive')).toBe(false);

    // Department with zero active staff -> never silently assigns another department or off-duty staff
    const emptyPool = rankCandidatesForDepartment(workloads, shifts, 'dept-empty', nowMs);
    expect(emptyPool.recommendedCandidate).toBeNull();
    expect(emptyPool.policyNotice.variant).toBe('no_eligible_staff');
  });
});
