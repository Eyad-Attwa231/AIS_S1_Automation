import type { TaskStatus, TaskPriority } from './task';

export interface Profile {
  id: string; // matches auth.uid()
  full_name: string;
  phone?: string;
  role: 'guest' | 'employee' | 'admin';
}

export interface ShiftRecord {
  id: string;
  employeeId: string;
  startTime: string;
  endTime: string;
  notes?: string | null;
  createdAt?: string;
}

export type EmployeeShiftAvailability = 'on_shift' | 'off_shift' | 'unscheduled';

export interface StaffMember {
  id: string; // employees.id
  profileId: string;
  name: string;
  nameAr?: string;
  email?: string;
  role: string; // job_title
  departmentId: string;
  departmentName?: string;
  isActive: boolean;
  isOnDuty?: boolean;
  activeTasksCount?: number;
  workloadScore?: number;
  shiftStatus?: EmployeeShiftAvailability;
  currentShift?: ShiftRecord | null;
  nextShift?: ShiftRecord | null;
  phone?: string;
}

export interface Department {
  id: string;
  name: string;
  nameAr?: string;
  code?: string;
  description: string;
  descriptionAr?: string;
  managerName?: string;
  staffCount?: number;
  onShiftCount?: number;
  openTasksCount?: number;
}

export interface NotificationItem {
  id: string;
  profileId?: string;
  title: string;
  titleAr?: string;
  message: string;
  messageAr?: string;
  type?: 'assignment' | 'warning' | 'escalation' | 'info';
  isRead: boolean;
  createdAt: string;
}

export type AuditEventType =
  | 'created'
  | 'assigned'
  | 'reassigned'
  | 'status_changed'
  | 'escalated'
  | 'resolved'
  | 'reopened'
  | 'cancelled'
  | 'note_added';

export interface TaskLifecycleEvent {
  id: string;
  taskId: string;
  eventType: AuditEventType | 'Created' | 'Assigned' | 'StatusChanged' | 'Escalated' | 'CommentAdded';
  fromStatus?: TaskStatus | string | null;
  toStatus?: TaskStatus | string | null;
  oldAssigneeId?: string | null;
  newAssigneeId?: string | null;
  oldAssigneeName?: string;
  newAssigneeName?: string;
  actorProfileId?: string | null;
  actor: string;
  actorRole?: string;
  source?: 'ui' | 'workflow-gateway' | 'n8n' | 'db_trigger' | 'system' | string;
  reason?: string | null;
  timestamp: string;
  notes?: string;
}

export interface TaskInternalNote {
  id: string;
  taskId: string;
  authorProfileId: string;
  authorName: string;
  authorRole: 'employee' | 'admin';
  body: string;
  createdAt: string;
}

export interface TaskItem {
  id: string; // UUID
  taskNumber: string;
  title: string;
  titleAr?: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  departmentId: string;
  departmentName: string;
  assignedEmployeeId?: string | null;
  assignedTo?: StaffMember;
  roomNumber?: string;
  guestRequestId?: string | null;
  guestRequestStatus?: string;
  sourceModule?: string;
  aiSummary?: string;
  requestCategory?: string;
  sentiment?: string;
  slaDeadlineMinutes?: number;
  createdAt: string;
  dueAt: string | null;
  completedAt?: string | null;
  isOverdue?: boolean;
  events?: TaskLifecycleEvent[];
  internalNotes?: TaskInternalNote[];
}

export type IntegrationHealthStatus =
  | 'verified'
  | 'configured'
  | 'unavailable'
  | 'unconfigured'
  | 'error';

export interface BulkAssignItemResult {
  taskId: string;
  title: string;
  outcome: 'assigned' | 'skipped_concurrent' | 'no_eligible_staff' | 'failed';
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  onShift?: boolean;
  error?: string;
}

export interface BulkAssignResponse {
  success: boolean;
  partial?: boolean;
  isPendingIntegration?: boolean;
  error?: string;
  summary: {
    total: number;
    assigned: number;
    skippedConcurrent: number;
    noEligibleStaff: number;
    failed: number;
  };
  results: BulkAssignItemResult[];
}
