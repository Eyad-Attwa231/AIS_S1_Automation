import type { NavigationPage } from '../components/shared/Sidebar';

const VALID_PAGES: readonly NavigationPage[] = [
  'dashboard',
  'my-tasks',
  'assignment',
  'departments',
  'notifications',
  'ai-insights',
] as const;

export interface TasksUrlFilterState {
  search: string;
  status: string;
  priority: string;
  departmentId: string;
  category: string;
  sentiment: string;
  overdueOnly: boolean;
  viewMode: 'table' | 'kanban';
  showCancelledColumn: boolean;
  tablePage: number;
}

export const DEFAULT_TASKS_FILTER_STATE: TasksUrlFilterState = {
  search: '',
  status: 'ALL',
  priority: 'ALL',
  departmentId: 'ALL',
  category: 'ALL',
  sentiment: 'ALL',
  overdueOnly: false,
  viewMode: 'table',
  showCancelledColumn: false,
  tablePage: 1,
};

export function parsePageFromSearch(searchStr: string): NavigationPage {
  const params = new URLSearchParams(searchStr);
  const raw = params.get('page') as NavigationPage | null;
  if (raw && (VALID_PAGES as readonly string[]).includes(raw)) {
    return raw;
  }
  return 'dashboard';
}

export function parseTasksFiltersFromSearch(
  searchStr: string,
  fallbackViewMode: 'table' | 'kanban' = 'table'
): TasksUrlFilterState {
  const params = new URLSearchParams(searchStr);
  const rawView = params.get('view');
  const viewMode =
    rawView === 'kanban' || rawView === 'table' ? rawView : fallbackViewMode;
  const parsedPage = Number.parseInt(params.get('p') || '1', 10);

  return {
    search: params.get('q') ?? '',
    status: params.get('status') ?? 'ALL',
    priority: params.get('priority') ?? 'ALL',
    departmentId: params.get('dept') ?? 'ALL',
    category: params.get('category') ?? 'ALL',
    sentiment: params.get('sentiment') ?? 'ALL',
    overdueOnly: params.get('overdue') === '1' || params.get('overdue') === 'true',
    viewMode,
    showCancelledColumn: params.get('cancelled') === '1',
    tablePage: Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1,
  };
}

export function buildSearchWithState(
  currentSearch: string,
  page: NavigationPage,
  taskFilters?: Partial<TasksUrlFilterState>
): string {
  const params = new URLSearchParams(currentSearch);

  if (page === 'dashboard') {
    params.delete('page');
  } else {
    params.set('page', page);
  }

  if (page !== 'my-tasks') {
    for (const key of ['q', 'status', 'priority', 'dept', 'category', 'sentiment', 'overdue', 'view', 'cancelled', 'p']) {
      params.delete(key);
    }
  } else if (taskFilters) {
    const setOrDelete = (key: string, val: string | undefined, defaultVal = '') => {
      if (!val || val === defaultVal) params.delete(key);
      else params.set(key, val);
    };

    setOrDelete('q', taskFilters.search?.trim(), '');
    setOrDelete('status', taskFilters.status, 'ALL');
    setOrDelete('priority', taskFilters.priority, 'ALL');
    setOrDelete('dept', taskFilters.departmentId, 'ALL');
    setOrDelete('category', taskFilters.category, 'ALL');
    setOrDelete('sentiment', taskFilters.sentiment, 'ALL');
    setOrDelete('overdue', taskFilters.overdueOnly ? '1' : '', '');
    setOrDelete('view', taskFilters.viewMode, 'table');
    setOrDelete('cancelled', taskFilters.showCancelledColumn ? '1' : '', '');
    setOrDelete(
      'p',
      taskFilters.tablePage && taskFilters.tablePage > 1
        ? String(taskFilters.tablePage)
        : '',
      ''
    );
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export function clampPageNumber(currentPage: number, totalItems: number, pageSize: number): number {
  const totalPages = Math.max(1, Math.ceil(Math.max(0, totalItems) / Math.max(1, pageSize)));
  return Math.min(Math.max(1, currentPage), totalPages);
}
