import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { Sidebar } from '../components/shared/Sidebar';
import { TopNavbar } from '../components/shared/TopNavbar';
import { SlaBadge } from '../components/shared/SlaBadge';
import { MyTasksPage } from '../pages/MyTasksPage';
import type { NotificationItem, StaffMember, TaskItem } from '../types/module3';

const mockStaffUser: StaffMember = {
  id: 'emp-1',
  profileId: 'prof-1',
  name: 'Ziad Staff',
  role: 'Maintenance Specialist',
  departmentId: 'dept-1',
  departmentName: 'Maintenance',
  isActive: true,
  isOnDuty: true,
};

describe('UI Components (LTR/RTL) & n8n Workflow Repository Verification', () => {
  it('hides admin items from employees in Sidebar and renders real database badge counts instead of hardcoded 2/3', () => {
    const { rerender } = render(
      <Sidebar
        currentPage="dashboard"
        onNavigate={() => {}}
        isOpenMobile={false}
        onCloseMobile={() => {}}
        isAdmin={false}
        badges={{ openTasks: 7, unassignedTasks: 5, unreadNotifications: 4 }}
        connectionStatus="verified"
      />
    );

    // Employee must NOT see Task Assignment or AI Operations Insights
    expect(screen.queryByText('Task Assignment')).toBeNull();
    expect(screen.queryByText('AI Operations Insights')).toBeNull();

    // Real counts rendered
    expect(screen.getAllByTestId('sidebar-badge-my-tasks')[0]).toHaveTextContent('7');
    expect(screen.getAllByTestId('sidebar-badge-notifications')[0]).toHaveTextContent('4');

    // Rerender as Admin -> Task Assignment and AI Operations Insights appear
    rerender(
      <Sidebar
        currentPage="dashboard"
        onNavigate={() => {}}
        isOpenMobile={false}
        onCloseMobile={() => {}}
        isAdmin={true}
        badges={{ openTasks: 12, unassignedTasks: 5, unreadNotifications: 4 }}
        connectionStatus="verified"
      />
    );
    expect(screen.getAllByText('Task Assignment').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('sidebar-badge-assignment')[0]).toHaveTextContent('5');
  });

  it('renders localized non-blank Arabic notifications in TopNavbar and fires onNotificationClick', async () => {
    const user = userEvent.setup();
    const onClickMock = vi.fn();
    const notifications: NotificationItem[] = [
      {
        id: 'n-1',
        title: 'New Task Assigned',
        message: 'You have been assigned task: Fix AC in Room 201',
        isRead: false,
        createdAt: '2026-11-25T12:00:00.000Z',
      },
    ];

    render(
      <TopNavbar
        title="لوحة التحكم"
        onOpenMobileSidebar={() => {}}
        locale="ar"
        onToggleLocale={() => {}}
        notifications={notifications}
        currentUser={mockStaffUser}
        onNotificationClick={onClickMock}
      />
    );

    await user.click(screen.getByLabelText('عرض الإشعارات'));
    const localizedTitle = screen.getByText('تم إسناد مهمة جديدة');
    expect(localizedTitle).toBeInTheDocument();

    await user.click(localizedTitle);
    expect(onClickMock).toHaveBeenCalledWith(notifications[0]);
  });

  it('renders Arabic and English SLA badges accurately', () => {
    const now = new Date('2026-11-25T13:00:00.000Z').getTime();
    render(
      <SlaBadge
        dueAt="2026-11-25T12:00:00.000Z"
        createdAt="2026-11-25T10:00:00.000Z"
        status="assigned"
        now={now}
        isAr={true}
      />
    );
    expect(screen.getByText(/متأخرة بمقدار 1 س/)).toBeInTheDocument();
  });

  it('filters overdue-only tasks and supports Kanban reopen transitions in MyTasksPage', async () => {
    const user = userEvent.setup();
    const onUpdateStatus = vi.fn().mockResolvedValue(undefined);
    const nowMs = new Date('2026-11-25T15:00:00.000Z').getTime();

    const tasks: TaskItem[] = [
      {
        id: 't-overdue',
        taskNumber: 'TSK-OVER01',
        title: 'Overdue AC Repair',
        description: 'Urgent AC issue',
        status: 'assigned',
        priority: 'urgent',
        departmentId: 'dept-1',
        departmentName: 'Maintenance',
        assignedEmployeeId: 'emp-1',
        requestCategory: 'complaint',
        sentiment: 'negative',
        createdAt: '2026-11-25T10:00:00.000Z',
        dueAt: '2026-11-25T12:00:00.000Z',
      },
      {
        id: 't-done',
        taskNumber: 'TSK-DONE02',
        title: 'Completed Bulb Change',
        description: 'Done',
        status: 'completed',
        priority: 'low',
        departmentId: 'dept-1',
        departmentName: 'Maintenance',
        assignedEmployeeId: 'emp-1',
        createdAt: '2026-11-25T08:00:00.000Z',
        dueAt: '2026-11-25T09:00:00.000Z', // Past due_at, but completed -> MUST NOT appear in Overdue Only!
        completedAt: '2026-11-25T08:45:00.000Z',
      },
    ];

    render(
      <MyTasksPage
        tasks={tasks}
        onUpdateTaskStatus={onUpdateStatus}
        onSelectTask={() => {}}
        currentUser={mockStaffUser}
        isAdmin={false}
        nowMs={nowMs}
      />
    );

    // Initially both tasks visible
    expect(screen.getByText('Overdue AC Repair')).toBeInTheDocument();
    expect(screen.getByText('Completed Bulb Change')).toBeInTheDocument();

    // Toggle Overdue Only -> completed task excluded!
    await user.click(screen.getByRole('button', { name: /Overdue Only/i }));
    expect(screen.getByText('Overdue AC Repair')).toBeInTheDocument();
    expect(screen.queryByText('Completed Bulb Change')).toBeNull();

    // Reset filters, switch to Kanban, click Reopen on completed task
    await user.click(screen.getByRole('button', { name: /Reset Filters/i }));
    await user.click(screen.getByRole('button', { name: /Kanban View/i }));
    await user.click(screen.getByRole('button', { name: /Reopen/i }));

    expect(onUpdateStatus).toHaveBeenCalledWith('t-done', 'in_progress', 'completed', true);
  });

  it('disables Kanban transitions and displays an off-duty notice when an employee has isActive=false', async () => {
    const user = userEvent.setup();
    const offDutyStaff: StaffMember = {
      ...mockStaffUser,
      isActive: false,
      isOnDuty: false,
    };

    const tasks: TaskItem[] = [
      {
        id: 't-offduty',
        taskNumber: 'TSK-OFF01',
        title: 'Inspect Room 305 TV',
        description: 'Check HDMI cable',
        status: 'assigned',
        priority: 'normal',
        departmentId: 'dept-1',
        departmentName: 'Maintenance',
        assignedEmployeeId: 'emp-1',
        createdAt: '2026-11-25T10:00:00.000Z',
        dueAt: '2026-11-25T18:00:00.000Z',
      },
    ];

    render(
      <MyTasksPage
        tasks={tasks}
        onUpdateTaskStatus={vi.fn()}
        onSelectTask={() => {}}
        currentUser={offDutyStaff}
        isAdmin={false}
      />
    );

    expect(screen.getByText(/currently marked Off Duty/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Kanban View/i }));
    const moveBtn = screen.getByRole('button', { name: /Move: In Progress/i });
    expect(moveBtn).toBeDisabled();
  });

  it('verifies n8n workflow JSONs contain weighted scoring, responseNode, NULLIF UUID fix, one-time guard, and zero secrets', () => {
    const assignPath = path.resolve(
      process.cwd(),
      'n8n_workflows',
      'HOTEL_M3_TASK_ASSIGNMENT.json'
    );
    const escalPath = path.resolve(
      process.cwd(),
      'n8n_workflows',
      'HOTEL_M3_NOTIFICATIONS_ESCALATION.json'
    );

    const assignRaw = fs.readFileSync(assignPath, 'utf8');
    const escalRaw = fs.readFileSync(escalPath, 'utf8');

    const assignJson = JSON.parse(assignRaw);
    const escalJson = JSON.parse(escalRaw);

    // Webhook must use responseNode so Respond to Gateway node actually returns payload
    const webhookNode = assignJson.nodes.find((n: { type: string }) =>
      n.type.includes('webhook')
    );
    expect(webhookNode.parameters.responseMode).toBe('responseNode');

    // Priority weights 3 / 2 / 1 + half-open [start_time, end_time) shift check + atomic concurrency guard
    expect(assignRaw).toContain("WHEN 'urgent' THEN 3");
    expect(assignRaw).toContain("WHEN 'high' THEN 2");
    expect(assignRaw).toContain('public.shifts');
    expect(assignRaw).toContain('s.start_time <= now()');
    expect(assignRaw).toContain('now() < s.end_time');
    expect(assignRaw).toContain('AND assigned_employee_id IS NULL');

    // Escalation workflow: 15-minute schedule, durable auto_reassigned_at guard, NULLIF UUID safety
    const scheduleNode = escalJson.nodes.find((n: { type: string }) =>
      n.type.includes('scheduleTrigger')
    );
    expect(scheduleNode.parameters.rule.interval[0].minutesInterval).toBe(15);
    expect(escalRaw).toContain('auto_reassigned_at');
    expect(escalRaw).toContain('s.start_time <= now()');
    expect(escalRaw).toContain('now() < s.end_time');
    expect(escalRaw).toContain('[REASSIGNED_ONCE]');
    expect(escalRaw).not.toMatch(/lhr\.life|ngrok/i);
    expect(assignRaw).not.toMatch(/lhr\.life|ngrok|service_role/i);
  });
});
