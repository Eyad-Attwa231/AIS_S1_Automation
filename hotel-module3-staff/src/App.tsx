import React, { useState, useEffect, useCallback, useRef } from 'react';
import { DashboardLayout } from './components/shared/DashboardLayout';
import type { NavigationPage } from './components/shared/Sidebar';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { MyTasksPage } from './pages/MyTasksPage';
import { TaskAssignmentPage } from './pages/TaskAssignmentPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { NotificationsEscalationPage } from './pages/NotificationsEscalationPage';
import { AiInsightsPage } from './pages/AiInsightsPage';
import { LoginPage } from './pages/LoginPage';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { LoadingState } from './components/shared/LoadingState';
import { ErrorState } from './components/shared/ErrorState';
import {
  ToastContainer,
  resolveNotificationToastVariant,
  findRelevantTask,
  type ToastItem,
} from './components/shared/ToastContainer';
import type {
  TaskItem,
  StaffMember,
  Department,
  NotificationItem,
  ShiftRecord,
  TaskLifecycleEvent,
  IntegrationHealthStatus,
} from './types/module3';
import type { TaskStatus } from './types/task';
import {
  isDbAuditAndNotesEnabled,
  taskService,
  type SidebarCounts,
} from './services/taskService';
import { authService, type AuthState } from './services/authService';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { isOpenTaskStatus, isTaskOverdueOpen } from './utils/taskLifecycle';
import {
  getLocalizedNotificationContent,
  RealtimeToastDeduplicator,
  resolveTaskForNotification,
} from './utils/notificationUtils';
import {
  buildSearchWithState,
  DEFAULT_TASKS_FILTER_STATE,
  parsePageFromSearch,
  parseTasksFiltersFromSearch,
  type TasksUrlFilterState,
} from './utils/urlState';
import {
  loadAlertPreferences,
  saveAlertPreferences,
  triggerOptionalAlertSideEffects,
  type AlertPreferences,
} from './utils/alertPreferences';

const ADMIN_ONLY_PAGES: readonly NavigationPage[] = ['assignment', 'ai-insights'];

export const App: React.FC = () => {
  // Initialize navigation & task filters from URL query parameters
  const [currentPage, setCurrentPageState] = useState<NavigationPage>(() =>
    typeof window !== 'undefined' ? parsePageFromSearch(window.location.search) : 'dashboard'
  );
  const [taskFilters, setTaskFiltersState] = useState<TasksUrlFilterState>(() => {
    let savedView: 'table' | 'kanban' = 'table';
    try {
      const saved = localStorage.getItem('hms_m3_tasks_view_mode');
      if (saved === 'kanban' || saved === 'table') savedView = saved;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined'
      ? parseTasksFiltersFromSearch(window.location.search, savedView)
      : { ...DEFAULT_TASKS_FILTER_STATE, viewMode: savedView };
  });

  const [locale, setLocale] = useState<'en' | 'ar'>('en');
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(() =>
    loadAlertPreferences()
  );

  // Auth State
  const [authState, setAuthState] = useState<AuthState>({
    isAuthenticated: false,
    isLoading: true,
    user: null,
    profile: null,
    employee: null,
    role: null,
    error: null,
  });

  // Real Database Data States
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [unassignedTasks, setUnassignedTasks] = useState<TaskItem[]>([]);
  const [employeeWorkloads, setEmployeeWorkloads] = useState<
    Array<{ employee: StaffMember; activeTasksCount: number; workloadScore?: number }>
  >([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<TaskLifecycleEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [sidebarCounts, setSidebarCounts] = useState<SidebarCounts>({
    openTasksCount: 0,
    unassignedTasksCount: 0,
    unreadNotificationsCount: 0,
  });
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Health & Clock States
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [gatewayHealth, setGatewayHealth] =
    useState<IntegrationHealthStatus>('configured');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isAr = locale === 'ar';

  const tasksRef = useRef<TaskItem[]>(tasks);
  const authStateRef = useRef<AuthState>(authState);
  const isArRef = useRef<boolean>(isAr);
  const alertPrefsRef = useRef<AlertPreferences>(alertPrefs);
  const selfUpdatedTaskRef = useRef<{ taskId: string; timestamp: number } | null>(null);
  const toastDeduplicatorRef = useRef(new RealtimeToastDeduplicator(8000));

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);
  useEffect(() => {
    authStateRef.current = authState;
  }, [authState]);
  useEffect(() => {
    isArRef.current = isAr;
  }, [isAr]);
  useEffect(() => {
    alertPrefsRef.current = alertPrefs;
  }, [alertPrefs]);

  // Periodic 20s clock so overdue queues & metrics update as time passes without Realtime events
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  // URL Synchronization Helpers
  const syncUrl = useCallback(
    (nextPage: NavigationPage, nextFilters: TasksUrlFilterState, replace = false) => {
      if (typeof window === 'undefined') return;
      const nextSearch = buildSearchWithState(
        window.location.search,
        nextPage,
        nextFilters
      );
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      if (replace) {
        window.history.replaceState(null, '', nextUrl);
      } else {
        window.history.pushState(null, '', nextUrl);
      }
    },
    []
  );

  const navigateToPage = useCallback(
    (nextPage: NavigationPage, filterOverride?: Partial<TasksUrlFilterState>) => {
      setCurrentPageState(nextPage);
      setTaskFiltersState((prev) => {
        const merged = filterOverride ? { ...prev, ...filterOverride } : prev;
        syncUrl(nextPage, merged, false);
        return merged;
      });
    },
    [syncUrl]
  );

  const handleTaskFiltersChange = useCallback(
    (patch: Partial<TasksUrlFilterState>) => {
      setTaskFiltersState((prev) => {
        const merged = { ...prev, ...patch };
        syncUrl('my-tasks', merged, true);
        return merged;
      });
    },
    [syncUrl]
  );

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPageState(parsePageFromSearch(window.location.search));
      setTaskFiltersState((prev) =>
        parseTasksFiltersFromSearch(window.location.search, prev.viewMode)
      );
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleUpdateAlertPrefs = useCallback((next: AlertPreferences) => {
    setAlertPrefs(next);
    saveAlertPreferences(next);
  }, []);

  const addToast = useCallback((toast: Omit<ToastItem, 'id' | 'createdAt'>) => {
    const newToast: ToastItem = {
      ...toast,
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      createdAt: Date.now(),
    };
    setToasts((prev) => [newToast, ...prev].slice(0, 4));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // 1. Initial Auth Check and Auth State Listener
  const refreshAuth = useCallback(async () => {
    setAuthState((prev) => ({ ...prev, isLoading: true }));
    const state = await authService.getInitialAuthState();
    setAuthState(state);
  }, []);

  useEffect(() => {
    void refreshAuth();

    if (supabase) {
      const { data: authListener } = supabase.auth.onAuthStateChange(
        async (_event, session) => {
          if (session?.user) {
            const state = await authService.resolveUserData(
              session.user.id,
              session.user.email
            );
            setAuthState(state);
          } else {
            setAuthState((prev) => ({
              isAuthenticated: false,
              isLoading: false,
              user: null,
              profile: null,
              employee: null,
              role: null,
              error: prev.sessionExpired ? prev.error : null,
              sessionExpired: prev.sessionExpired,
            }));
          }
        }
      );

      return () => {
        authListener.subscription.unsubscribe();
      };
    }
  }, [refreshAuth]);

  // 2. Load Real Supabase Data for the authenticated staff/admin user
  const loadData = useCallback(async () => {
    if (
      !authState.isAuthenticated ||
      !authState.profile ||
      (authState.role !== 'admin' && authState.role !== 'employee')
    ) {
      return;
    }

    setIsDataLoading(true);
    setDataError(null);

    const isUserAdmin = authState.role === 'admin';
    const employeeId = authState.employee?.id;

    try {
      const shiftsRes = await taskService.getShifts();
      const fetchedShifts = shiftsRes.data;
      setShifts(fetchedShifts);

      const tasksPromise =
        isUserAdmin || employeeId
          ? taskService.getTasks({
              employeeId: isUserAdmin ? undefined : employeeId,
            })
          : Promise.resolve({ data: [] as TaskItem[], error: undefined, sessionExpired: false });

      const [tasksRes, deptsRes, staffRes, notifsRes, countsRes] = await Promise.all([
        tasksPromise,
        taskService.getDepartments(fetchedShifts),
        taskService.getEmployees(fetchedShifts),
        taskService.getNotifications(authState.profile.id),
        taskService.getSidebarCounts({
          isAdmin: isUserAdmin,
          employeeId,
          profileId: authState.profile.id,
        }),
      ]);

      if (tasksRes.sessionExpired) {
        await authService.signOut();
        setAuthState({
          isAuthenticated: false,
          isLoading: false,
          user: null,
          profile: null,
          employee: null,
          role: null,
          error: isArRef.current
            ? 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.'
            : 'Your session expired. Please sign in again.',
          sessionExpired: true,
        });
        return;
      }

      if (tasksRes.error) setDataError(tasksRes.error);
      setTasks(tasksRes.data);
      setSelectedTask((prevSelected) => {
        if (!prevSelected) return prevSelected;
        const updated = tasksRes.data.find((t) => t.id === prevSelected.id);
        return updated || prevSelected;
      });
      setDepartments(deptsRes.data);
      setStaffList(staffRes.data);
      setNotifications(notifsRes.data);
      setSidebarCounts(countsRes.data);

      if (isUserAdmin) {
        const [unassignedRes, workloadsRes, auditRes] = await Promise.all([
          taskService.getUnassignedTasks(),
          taskService.getEmployeeWorkloads(fetchedShifts),
          taskService.getRecentAuditEvents(250),
        ]);
        setUnassignedTasks(unassignedRes.data);
        setEmployeeWorkloads(workloadsRes.data);
        setAuditEvents(auditRes.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDataError(msg);
    } finally {
      setIsDataLoading(false);
    }
  }, [authState]);

  // Single consolidated Realtime subscription lifecycle (no duplicate listeners)
  useEffect(() => {
    if (
      authState.isAuthenticated &&
      authState.profile?.id &&
      (authState.role === 'admin' || authState.role === 'employee')
    ) {
      void loadData();

      const unsubscribeTasks = taskService.subscribeToTasks((payload) => {
        if (
          payload &&
          (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
          payload.new &&
          typeof payload.new.id === 'string'
        ) {
          const newRow = payload.new;
          const oldRow = payload.old;
          const currentEmployeeId = authStateRef.current.employee?.id;
          const newAssignee = newRow.assigned_employee_id ?? newRow.assigned_to;

          if (currentEmployeeId && newAssignee && newAssignee === currentEmployeeId) {
            let shouldToast = false;
            if (payload.eventType === 'INSERT') {
              shouldToast = true;
            } else {
              const existingTask = tasksRef.current.find((t) => t.id === newRow.id);
              const prevAssignee =
                oldRow?.assigned_employee_id ??
                oldRow?.assigned_to ??
                existingTask?.assignedEmployeeId;
              const newStatus = String(newRow.status || '').toLowerCase();
              const selfUpdated = selfUpdatedTaskRef.current;
              const isSelfUpdate =
                selfUpdated !== null &&
                selfUpdated.taskId === newRow.id &&
                Date.now() - selfUpdated.timestamp < 4000;

              if (
                !isSelfUpdate &&
                prevAssignee !== currentEmployeeId &&
                newStatus === 'assigned'
              ) {
                shouldToast = true;
              }
            }

            const dedupeKey = `task-assign:${newRow.id}:${currentEmployeeId}`;
            if (shouldToast && toastDeduplicatorRef.current.shouldAllow(dedupeKey)) {
              const taskFallback = taskService.mapTaskRow(newRow);
              const ar = isArRef.current;
              const titleText = ar ? 'تم إسناد مهمة جديدة' : 'New Task Assigned';
              const bodyText = newRow.title
                ? `${taskFallback.taskNumber}: ${String(newRow.title)}`
                : taskFallback.taskNumber;

              addToast({
                title: titleText,
                message: bodyText,
                variant: 'info',
                category: 'task_assigned',
                taskId: newRow.id,
                taskFallback,
              });

              triggerOptionalAlertSideEffects(
                dedupeKey,
                {
                  title: titleText,
                  body: bodyText,
                  urgent: String(newRow.priority || '').toLowerCase() === 'urgent',
                },
                alertPrefsRef.current
              );
            }
          }
        }

        void loadData();
      });

      const unsubscribeNotifs = taskService.subscribeToNotifications(
        authState.profile.id,
        (payload) => {
          if (payload?.eventType === 'INSERT' && payload.new) {
            const row = payload.new;
            const currentProfileId = authStateRef.current.profile?.id;
            if (!row.profile_id || row.profile_id === currentProfileId) {
              const variant = resolveNotificationToastVariant(row);
              const ar = isArRef.current;
              const localized = getLocalizedNotificationContent(
                {
                  title: String(row.title || ''),
                  message: String(row.message || ''),
                },
                ar
              );

              // Extract UUID if present to deduplicate overlapping task assignment + notification events
              const uuidMatch = String(row.message || '').match(
                /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
              );
              const currentEmpId = authStateRef.current.employee?.id || '';
              const isAssignmentNotif = /assigned task/i.test(
                `${String(row.title || '')} ${String(row.message || '')}`
              );
              const dedupeKey =
                isAssignmentNotif && uuidMatch && currentEmpId
                  ? `task-assign:${uuidMatch[0].toLowerCase()}:${currentEmpId}`
                  : `notif:${String(row.id || Date.now())}`;

              if (toastDeduplicatorRef.current.shouldAllow(dedupeKey)) {
                addToast({
                  title: localized.title,
                  message: localized.message,
                  variant,
                  category: 'notification',
                  notificationId: typeof row.id === 'string' ? row.id : undefined,
                  taskId: uuidMatch ? uuidMatch[0].toLowerCase() : undefined,
                });

                triggerOptionalAlertSideEffects(
                  dedupeKey,
                  {
                    title: localized.title,
                    body: localized.message,
                    urgent: variant === 'error' || variant === 'warning',
                  },
                  alertPrefsRef.current
                );
              }
            }
          }

          void loadData();
        }
      );

      return () => {
        unsubscribeTasks();
        unsubscribeNotifs();
      };
    }
  }, [authState.isAuthenticated, authState.profile?.id, authState.role, loadData, addToast]);

  // Direction and Locale
  useEffect(() => {
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
  }, [isAr, locale]);

  const handleToggleLocale = () => {
    setLocale((prev) => (prev === 'en' ? 'ar' : 'en'));
  };

  // Status Update Handler (validates transition + stamps/clears completed_at)
  const handleUpdateTaskStatus = async (
    taskId: string,
    newStatus: TaskStatus,
    currentStatus?: TaskStatus,
    hasAssignee?: boolean
  ) => {
    selfUpdatedTaskRef.current = { taskId, timestamp: Date.now() };
    const res = await taskService.updateStatus(taskId, newStatus, {
      currentStatus,
      isAdmin: authState.role === 'admin',
      hasAssignee,
    });
    if (res.sessionExpired) {
      await authService.signOut();
      await refreshAuth();
      throw new Error(res.error || 'Session expired');
    }
    if (!res.success) {
      throw new Error(res.error || 'Failed to update task status in Supabase');
    }
    await loadData();
  };

  // Task Assignment Handler (Admin-only via workflow-gateway)
  const handleAssignTask = async (taskId: string, targetEmployeeId: string) => {
    const res = await taskService.assignTaskViaGateway(
      taskId,
      targetEmployeeId,
      authState.role
    );
    if (res.isPendingIntegration) {
      setGatewayHealth('unavailable');
    } else if (res.success) {
      setGatewayHealth('verified');
      await loadData();
    }
    return res;
  };

  // Manual / Draft Reassignment Handler (Admin-only via workflow-gateway)
  const handleReassignTask = async (params: {
    taskId: string;
    employeeId: string;
    reason?: string;
    previousEmployeeId?: string | null;
  }) => {
    const res = await taskService.reassignTaskViaGateway({
      ...params,
      callerRole: authState.role,
      actorProfileId: authState.profile?.id,
    });
    if (res.isPendingIntegration) {
      setGatewayHealth('unavailable');
    } else if (res.success) {
      setGatewayHealth('verified');
      await loadData();
    }
    return res;
  };

  // Bulk Shift-Aware Auto-Assign Pending Handler (Admin-only)
  const handleAutoAssignPending = async (
    taskIds?: string[],
    onProgress?: (done: number, total: number) => void
  ) => {
    const res = await taskService.autoAssignPendingTasks({
      taskIds,
      callerRole: authState.role,
      onProgress,
    });
    if (res.isPendingIntegration) {
      setGatewayHealth('unavailable');
    } else if (res.summary.assigned > 0) {
      setGatewayHealth('verified');
    }
    await loadData();
    return res;
  };

  // Notification mark as read handler (synchronizes local list + sidebar badge immediately)
  const handleMarkNotificationRead = useCallback(async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
    setSidebarCounts((prev) => ({
      ...prev,
      unreadNotificationsCount: Math.max(0, prev.unreadNotificationsCount - 1),
    }));
    await taskService.markNotificationAsRead(notificationId);
  }, []);

  // Notification click handler (marks read, resolves task in memory or via DB, handles missing/inaccessible gracefully)
  const handleNotificationClick = useCallback(
    async (notif: NotificationItem) => {
      if (!notif.isRead) {
        void handleMarkNotificationRead(notif.id);
      }

      const resolution = resolveTaskForNotification(notif, tasks, unassignedTasks);
      if (resolution.task) {
        setSelectedTask(resolution.task);
        navigateToPage('my-tasks');
        return;
      }

      if (resolution.hasReference) {
        if (resolution.referencedTaskId) {
          const fetched = await taskService.getTaskById(resolution.referencedTaskId);
          if (fetched.data) {
            setSelectedTask(fetched.data);
            navigateToPage('my-tasks');
            return;
          }
        }

        // Referenced task was deleted or reassigned outside employee's authorized RLS scope
        addToast({
          title: isAr
            ? 'المهمة غير متاحة حالياً'
            : 'Referenced Task Unavailable',
          message: isAr
            ? 'ربما تم حذف المهمة أو إعادة إسنادها لموظف آخر خارج نطاق صلاحيتك.'
            : 'This task may have been removed or reassigned outside your authorized scope.',
          variant: 'warning',
          category: 'system',
          hideTaskAction: true,
        });
        return;
      }

      // Notification has no task reference -> open Notifications page cleanly
      navigateToPage('notifications');
    },
    [handleMarkNotificationRead, tasks, unassignedTasks, navigateToPage, addToast, isAr]
  );

  const handleToastClick = useCallback(
    async (toast: ToastItem) => {
      if (toast.notificationId) {
        void handleMarkNotificationRead(toast.notificationId);
      }

      const matchedTask = findRelevantTask(toast, tasks, unassignedTasks);
      if (matchedTask) {
        setSelectedTask(matchedTask);
        navigateToPage('my-tasks');
        return;
      }

      if (toast.taskId) {
        const fetched = await taskService.getTaskById(toast.taskId);
        if (fetched.data) {
          setSelectedTask(fetched.data);
          navigateToPage('my-tasks');
          return;
        }
      }

      navigateToPage('notifications');
    },
    [handleMarkNotificationRead, tasks, unassignedTasks, navigateToPage]
  );

  const handleMarkAllNotificationsRead = async () => {
    if (!authState.profile?.id) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setSidebarCounts((prev) => ({ ...prev, unreadNotificationsCount: 0 }));
    await taskService.markAllNotificationsAsRead(authState.profile.id);
  };

  const handleDutyStatusChange = useCallback(
    async (employeeId: string, isActive: boolean) => {
      setStaffList((prev) =>
        prev.map((s) =>
          s.id === employeeId ? { ...s, isActive, isOnDuty: isActive } : s
        )
      );

      setAuthState((prev) => {
        if (!prev.employee || prev.employee.id !== employeeId) return prev;
        return {
          ...prev,
          employee: {
            ...prev.employee,
            isActive,
            isOnDuty: isActive,
          },
        };
      });

      const [deptsRes, workloadsRes] = await Promise.all([
        taskService.getDepartments(shifts),
        authState.role === 'admin'
          ? taskService.getEmployeeWorkloads(shifts)
          : Promise.resolve(null),
      ]);

      if (!deptsRes.error) setDepartments(deptsRes.data);
      if (workloadsRes && !workloadsRes.error) setEmployeeWorkloads(workloadsRes.data);
    },
    [authState.role, shifts]
  );

  const handleSignOut = async () => {
    await authService.signOut();
    setTasks([]);
    setUnassignedTasks([]);
    setNotifications([]);
    setToasts([]);
    setSelectedTask(null);
    navigateToPage('dashboard');
  };

  // =========================================================================
  // Strict Authentication & Authorization Gates (No Privileged Content Flash)
  // =========================================================================
  if (authState.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA]">
        <LoadingState
          message={
            isAr
              ? 'جاري التحقق من الجلسة وصلاحيات الوصول...'
              : 'Verifying session and role permissions...'
          }
        />
      </div>
    );
  }

  if (!authState.isAuthenticated) {
    return (
      <LoginPage
        onLoginSuccess={refreshAuth}
        locale={locale}
        onToggleLocale={handleToggleLocale}
        initialNotice={authState.sessionExpired ? authState.error : null}
      />
    );
  }

  if (authState.role === 'guest') {
    return (
      <AccessDeniedPage
        userEmail={authState.user?.email}
        role="guest"
        onSignOut={handleSignOut}
        isAr={isAr}
      />
    );
  }

  // Block entry if profile resolution errored or role is missing/unknown
  if (authState.error || (authState.role !== 'admin' && authState.role !== 'employee')) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FA] p-4 gap-4">
        <ErrorState
          title={
            isAr
              ? 'تعذر التحقق من صلاحيات الحساب'
              : 'Unable to Verify Staff Profile Role'
          }
          message={
            authState.error ||
            (isAr
              ? 'لم يتم العثور على صلاحية موظف أو مشرف صالحة لهذا الحساب.'
              : 'No valid employee or administrator role could be resolved for this account.')
          }
          onRetry={refreshAuth}
          retryLabel={isAr ? 'إعادة المحاولة' : 'Retry Verification'}
        />
        <button
          type="button"
          onClick={handleSignOut}
          className="text-xs font-semibold text-[#64748B] hover:text-[#16324F] underline cursor-pointer"
        >
          {isAr ? 'تسجيل الخروج' : 'Sign out'}
        </button>
      </div>
    );
  }

  const isAdmin = authState.role === 'admin';

  const currentUser: StaffMember = authState.employee || {
    id: authState.user?.id || 'emp-user',
    profileId: authState.profile?.id || '',
    name: authState.profile?.full_name || authState.user?.email || 'Staff Member',
    email: authState.user?.email,
    role: isAdmin ? 'System Administrator' : 'Staff Member',
    departmentId: '',
    departmentName: isAdmin ? 'Hotel Administration' : 'Staff Operations',
    isActive: true,
    isOnDuty: true,
  };

  // Connection Health Status
  const connectionStatus: IntegrationHealthStatus = !isSupabaseConfigured
    ? 'unconfigured'
    : dataError
    ? 'error'
    : isDataLoading && tasks.length === 0
    ? 'configured'
    : 'verified';

  // Synchronized unread count & open counts
  const liveUnreadCount = notifications.filter((n) => !n.isRead).length;
  const computedOpenTasksCount = tasks.filter((t) => isOpenTaskStatus(t.status)).length;
  const sidebarBadges = {
    openTasks: tasks.length > 0 ? computedOpenTasksCount : sidebarCounts.openTasksCount,
    unassignedTasks: isAdmin
      ? unassignedTasks.length > 0
        ? unassignedTasks.length
        : sidebarCounts.unassignedTasksCount
      : undefined,
    unreadNotifications: liveUnreadCount,
  };

  // Dynamic Page Titles & Subtitles
  const getPageMeta = () => {
    switch (currentPage) {
      case 'dashboard':
        return {
          title: isAdmin
            ? isAr
              ? 'لوحة تحكم العمليات والتحليلات'
              : 'Operations & Analytics Dashboard'
            : isAr
            ? 'لوحة تحكم الموظف'
            : 'Staff Dashboard',
          subtitle: isAr
            ? `متابعة المهام ومؤشرات الـ SLA • (${currentUser.role})`
            : `Real-time task overview & SLA compliance • (${currentUser.role})`,
        };
      case 'my-tasks':
        return {
          title: isAdmin
            ? isAr
              ? 'جميع المهام وإدارة الحالات'
              : 'All Hotel Tasks & Lifecycle Board'
            : isAr
            ? 'مهامي المسندة'
            : 'My Assigned Tasks',
          subtitle: isDbAuditAndNotesEnabled()
            ? isAr
              ? 'تحديث الحالات (جدول وكانبان)، الملاحظات الداخلية، وسجل التدقيق'
              : 'Table & Drag-and-Drop Kanban, internal handover notes, and audit history'
            : isAr
            ? 'إدارة الحالات (جدول وكانبان) وتفاصيل المهام'
            : 'Table & Drag-and-Drop Kanban lifecycle board',
        };
      case 'assignment':
        return {
          title: isAr ? 'إسناد وتوزيع المهام' : 'Shift-Aware Task Assignment',
          subtitle: isAr
            ? 'إدارة المهام غير المسندة والإسناد التلقائي المراعي للورديات والأوزان (Admin)'
            : 'Unassigned queue, priority-weighted workloads, and shift-aware dispatch (Admin)',
        };
      case 'departments':
        return {
          title: isAr ? 'الأقسام والموظفون والورديات' : 'Departments, Staff & Shifts',
          subtitle: isAr
            ? 'عرض الأقسام وجداول الورديات من موديول 4 وإدارة التوافر للمشرفين'
            : 'Department directory, Module 4 active shift windows, and admin duty control',
        };
      case 'notifications':
        return {
          title: isAr ? 'الإشعارات والتصعيد' : 'Notifications & SLA Escalation',
          subtitle: isAr
            ? 'سجل التنبيهات المباشرة ومتابعة المهام المتأخرة والعاجلة'
            : 'Real-time staff alerts and dynamic SLA overdue queue',
        };
      case 'ai-insights':
        return {
          title: isAr
            ? 'تحليلات الذكاء الاصطناعي للعمليات'
            : 'AI Operations Insights',
          subtitle: isAr
            ? 'رصد الاختناقات، تغطية الورديات، ومسودات إعادة الإسناد المؤكدة بشرياً (Admin)'
            : 'Bottleneck detection, shift coverage, and human-confirmed reassignment drafts (Admin)',
        };
    }
  };

  const meta = getPageMeta();

  // Dynamic time-aware overdue & urgent open queues
  const overdueTasks = tasks.filter((t) => isTaskOverdueOpen(t.dueAt, t.status, nowMs));
  const urgentTasks = tasks.filter(
    (t) => t.priority === 'urgent' && isOpenTaskStatus(t.status)
  );

  // Route-level authorization enforcement for admin-only pages
  const isUnauthorizedAdminRoute =
    !isAdmin && ADMIN_ONLY_PAGES.includes(currentPage);

  return (
    <>
      <DashboardLayout
        currentPage={currentPage}
        onNavigate={(p) => navigateToPage(p)}
        pageTitle={meta.title}
        pageSubtitle={meta.subtitle}
        locale={locale}
        onToggleLocale={handleToggleLocale}
        notifications={notifications}
        currentUser={currentUser}
        isAdmin={isAdmin}
        sidebarBadges={sidebarBadges}
        connectionStatus={connectionStatus}
        onNotificationClick={(n) => void handleNotificationClick(n)}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onViewAllNotifications={() => navigateToPage('notifications')}
        alertPrefs={alertPrefs}
        onUpdateAlertPrefs={handleUpdateAlertPrefs}
        onSignOut={handleSignOut}
      >
        {!isSupabaseConfigured && (
          <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl text-xs text-[#DC2626] font-medium">
            ⚠️ Missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` in `.env`.
          </div>
        )}

        {dataError && (
          <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl text-xs text-[#DC2626] font-medium flex items-center justify-between gap-2">
            <span>Database Error: {dataError}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="underline font-semibold cursor-pointer"
            >
              {isAr ? 'إعادة المحاولة' : 'Retry'}
            </button>
          </div>
        )}

        {isUnauthorizedAdminRoute ? (
          <ErrorState
            title={
              isAr
                ? 'غير مصرح بالوصول (للمشرفين فقط)'
                : 'Restricted Route — Administrator Role Required'
            }
            message={
              isAr
                ? 'هذه الصفحة متاحة فقط لحسابات مديري النظام (Admin). تم حماية المسار على مستوى الواجهة والخدمات.'
                : 'This view is restricted to hotel administrators. Access is enforced in navigation, routing, and backend services.'
            }
            onRetry={() => navigateToPage('dashboard')}
            retryLabel={isAr ? 'العودة إلى لوحة التحكم' : 'Return to Dashboard'}
          />
        ) : (
          <>
            {currentPage === 'dashboard' && (
              <StaffDashboardPage
                currentUser={currentUser}
                tasks={tasks}
                notifications={notifications}
                departments={departments}
                staffList={staffList}
                shifts={shifts}
                auditEvents={auditEvents}
                isAdmin={isAdmin}
                onViewTask={(task) => {
                  setSelectedTask(task);
                  navigateToPage('my-tasks');
                }}
                onNavigateToTasks={() => navigateToPage('my-tasks')}
                onViewDelayedTasks={() =>
                  navigateToPage('my-tasks', {
                    overdueOnly: true,
                    status: 'ALL',
                    tablePage: 1,
                  })
                }
                onNavigateToNotifications={() => navigateToPage('notifications')}
                isAr={isAr}
              />
            )}

            {currentPage === 'my-tasks' && (
              <MyTasksPage
                tasks={tasks}
                onUpdateTaskStatus={handleUpdateTaskStatus}
                onReassignTask={isAdmin ? handleReassignTask : undefined}
                selectedTask={selectedTask}
                onSelectTask={setSelectedTask}
                currentUser={currentUser}
                userRole={authState.role}
                isAdmin={isAdmin}
                departments={departments}
                employeeWorkloads={employeeWorkloads}
                shifts={shifts}
                staffList={staffList}
                filters={taskFilters}
                onFiltersChange={handleTaskFiltersChange}
                nowMs={nowMs}
                isAr={isAr}
              />
            )}

            {currentPage === 'assignment' && (
              <TaskAssignmentPage
                unassignedTasks={unassignedTasks}
                employeeWorkloads={employeeWorkloads}
                shifts={shifts}
                departments={departments}
                onAssignTask={handleAssignTask}
                onAutoAssignPending={handleAutoAssignPending}
                gatewayHealth={gatewayHealth}
                recentAssignedTasks={tasks}
                isLoading={isDataLoading}
                error={dataError}
                onRefresh={loadData}
                isAdmin={isAdmin}
                isAr={isAr}
              />
            )}

            {currentPage === 'departments' && (
              <DepartmentsPage
                departments={departments}
                staffList={staffList}
                shifts={shifts}
                currentUser={currentUser}
                userRole={authState.role}
                onDutyStatusChange={handleDutyStatusChange}
                isLoading={isDataLoading}
                error={dataError}
                onRefresh={loadData}
                isAr={isAr}
              />
            )}

            {currentPage === 'notifications' && (
              <NotificationsEscalationPage
                notifications={notifications}
                overdueTasks={overdueTasks}
                urgentTasks={urgentTasks}
                escalationStatus={
                  !isSupabaseConfigured
                    ? 'unconfigured'
                    : notifications.some((n) =>
                        /URGENT SLA BREACH:|SLA Delayed Warning:|\[REASSIGNED_ONCE\]/i.test(
                          `${n.title} ${n.message}`
                        )
                      )
                    ? 'verified'
                    : 'configured'
                }
                isLoading={isDataLoading}
                error={dataError}
                onRefresh={loadData}
                onMarkAsRead={handleMarkNotificationRead}
                onMarkAllAsRead={handleMarkAllNotificationsRead}
                onNotificationClick={(n) => void handleNotificationClick(n)}
                onViewTask={(task) => {
                  setSelectedTask(task);
                  navigateToPage('my-tasks');
                }}
                isAr={isAr}
              />
            )}

            {currentPage === 'ai-insights' && (
              <AiInsightsPage
                tasks={tasks}
                departments={departments}
                staffList={staffList}
                shifts={shifts}
                currentUser={currentUser}
                isAdmin={isAdmin}
                onOpenTaskByNumber={(taskNumber) => {
                  const found =
                    tasks.find(
                      (t) => t.taskNumber.toUpperCase() === taskNumber.toUpperCase()
                    ) ||
                    unassignedTasks.find(
                      (t) => t.taskNumber.toUpperCase() === taskNumber.toUpperCase()
                    );
                  if (found) {
                    setSelectedTask(found);
                    navigateToPage('my-tasks');
                  }
                }}
                onConfirmDraftReassignment={handleReassignTask}
                isAr={isAr}
              />
            )}
          </>
        )}
      </DashboardLayout>

      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        onToastClick={(t) => void handleToastClick(t)}
        isAr={isAr}
      />
    </>
  );
};

export default App;
