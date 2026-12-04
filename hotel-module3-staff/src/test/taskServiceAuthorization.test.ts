import { describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const fromMock = vi.fn((_table?: string) => ({
  update: () => ({
    eq: () => ({
      select: () => ({
        maybeSingle: async () => ({ data: null, error: { message: 'Should not be called' } }),
      }),
    }),
  }),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
    from: (table: string) => fromMock(table),
  },
}));

import { taskService } from '../services/taskService';

describe('taskService Mapping, Authorization & Contract Guards', () => {
  it('preserves null dueAt when database due_at is NULL instead of fabricating now()', () => {
    const mapped = taskService.mapTaskRow({
      id: 'aaaa1111-bbbb-cccc-dddd-eeeeffff0000',
      department_id: 'dept-1',
      title: 'Check lobby lights',
      status: 'pending',
      priority: 'normal',
      due_at: null,
      created_at: '2026-11-25T09:00:00.000Z',
    });

    expect(mapped.dueAt).toBeNull();
    expect(mapped.isOverdue).toBe(false);
    expect(mapped.taskNumber).toBe('TSK-AAAA1111');
  });

  it('blocks non-admin callers from assigning, reassigning, bulk assigning, or toggling duty status', async () => {
    const assignRes = await taskService.assignTaskViaGateway('t-1', 'emp-1', 'employee');
    expect(assignRes.success).toBe(false);
    expect(assignRes.error).toMatch(/Only administrators/i);

    const reassignRes = await taskService.reassignTaskViaGateway({
      taskId: 't-1',
      employeeId: 'emp-2',
      callerRole: 'employee',
    });
    expect(reassignRes.success).toBe(false);
    expect(reassignRes.error).toMatch(/Only administrators/i);

    const bulkRes = await taskService.autoAssignPendingTasks({ callerRole: 'employee' });
    expect(bulkRes.success).toBe(false);

    const dutyRes = await taskService.updateEmployeeDutyStatus('emp-1', false, 'employee');
    expect(dutyRes.success).toBe(false);
    expect(dutyRes.error).toMatch(/Only administrators/i);
  });

  it('never silently falls back to direct browser DB writes when workflow-gateway returns 403 Forbidden', async () => {
    invokeMock.mockResolvedValueOnce({
      data: { error: 'Forbidden: Admin access required' },
      error: { message: 'Forbidden', context: { status: 403 } },
    });

    const res = await taskService.assignTaskViaGateway('t-1', 'emp-1', 'admin');
    expect(res.success).toBe(false);
    expect(res.isPendingIntegration).toBeUndefined();
    expect(res.error).toMatch(/Forbidden|Admin/i);
  });

  it('blocks guest accounts from adding internal staff notes and enforces note validation', async () => {
    const guestNote = await taskService.addTaskInternalNote({
      taskId: 't-1',
      authorProfileId: 'g-1',
      authorName: 'Guest',
      callerRole: 'guest',
      body: 'Attempted guest note',
    });
    expect(guestNote.success).toBe(false);
    expect(guestNote.error).toMatch(/Forbidden/i);

    const emptyNote = await taskService.addTaskInternalNote({
      taskId: 't-1',
      authorProfileId: 's-1',
      authorName: 'Staff',
      callerRole: 'employee',
      body: '   ',
    });
    expect(emptyNote.success).toBe(false);
  });

  it('disables browser-side manual task creation by default per Shared Contract', async () => {
    const createRes = await taskService.createTask(
      {
        title: 'Test manual task',
        departmentId: 'dept-1',
        priority: 'normal',
      },
      'admin'
    );
    expect(createRes.success).toBe(false);
    expect(createRes.error).toMatch(/disabled per team contract/i);
  });

  it('delegates reassignTaskViaGateway to assign_task by default and rejects stale concurrent reassignments', async () => {
    invokeMock.mockClear();
    fromMock.mockClear();

    // 1. Stale concurrent assignment mismatch -> blocked before invoking gateway
    fromMock.mockImplementationOnce(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 't-race',
              department_id: 'd-1',
              title: 'Fix AC',
              status: 'assigned',
              assigned_employee_id: 'emp-other',
              created_at: '2026-11-25T10:00:00.000Z',
            },
            error: null,
          }),
        }),
      }),
    }) as any);

    const raceRes = await taskService.reassignTaskViaGateway({
      taskId: 't-race',
      employeeId: 'emp-new',
      previousEmployeeId: 'emp-1',
      callerRole: 'admin',
    });
    expect(raceRes.success).toBe(false);
    expect(raceRes.error).toMatch(/changed concurrently/i);
    expect(invokeMock).not.toHaveBeenCalled();

    // 2. Matching current assignee -> delegates to assign_task (no 400 unknown_action on v27)
    fromMock.mockImplementationOnce(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 't-ok',
              department_id: 'd-1',
              title: 'Fix AC',
              status: 'assigned',
              assigned_employee_id: 'emp-1',
              created_at: '2026-11-25T10:00:00.000Z',
            },
            error: null,
          }),
        }),
      }),
    }) as any);
    invokeMock.mockResolvedValueOnce({ data: { success: true }, error: null });

    const okRes = await taskService.reassignTaskViaGateway({
      taskId: 't-ok',
      employeeId: 'emp-2',
      previousEmployeeId: 'emp-1',
      callerRole: 'admin',
    });
    expect(okRes.success).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith('workflow-gateway', {
      body: {
        action: 'assign_task',
        payload: { task_id: 't-ok', employee_id: 'emp-2' },
      },
    });
  });

  it('skips REST queries to undeployed task_events and task_internal_notes tables by default', async () => {
    fromMock.mockClear();

    const auditRes = await taskService.getTaskAuditEvents('t-1', {
      id: 't-1',
      taskNumber: 'TSK-1',
      title: 'Test Task',
      description: '',
      status: 'pending',
      priority: 'normal',
      departmentId: 'd-1',
      departmentName: 'Housekeeping',
      createdAt: '2026-11-25T10:00:00.000Z',
      dueAt: null,
    });
    const recentRes = await taskService.getRecentAuditEvents(50);
    const notesRes = await taskService.getTaskInternalNotes('t-1');

    expect(auditRes.isPersistedTable).toBe(false);
    expect(auditRes.data).toHaveLength(1);
    expect(recentRes).toEqual({ data: [], isAvailable: false });
    expect(notesRes).toEqual({ data: [], isTableAvailable: false });
    expect(fromMock).not.toHaveBeenCalled();
  });
});
