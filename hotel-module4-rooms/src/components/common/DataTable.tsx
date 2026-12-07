import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../context/LanguageContext';
import { LoadingState } from './LoadingState';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { FilterBar, FilterSelect } from './FilterBar';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  render?: (row: T, index: number) => React.ReactNode;
  sortable?: boolean;
  align?: 'start' | 'center' | 'end';
  className?: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  keyExtractor: (row: T) => string;
  // States
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  // Search & Filter
  searchable?: boolean;
  searchKeys?: (keyof T | string)[];
  searchPlaceholder?: string;
  filters?: FilterSelect[];
  onResetFilters?: () => void;
  hasActiveFilters?: boolean;
  extraHeaderControls?: React.ReactNode;
  // Pagination
  pagination?: boolean;
  pageSize?: number;
  // Empty State Customization
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
  // Row Actions & Click
  onRowClick?: (row: T) => void;
  className?: string;
}

export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  keyExtractor,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  searchable = true,
  searchKeys = [],
  searchPlaceholder,
  filters = [],
  onResetFilters,
  hasActiveFilters = false,
  extraHeaderControls,
  pagination = true,
  pageSize = 8,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  onRowClick,
  className = '',
}: DataTableProps<T>) {
  const { language } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState<{
    key: string | null;
    direction: 'asc' | 'desc' | null;
  }>({
    key: null,
    direction: null,
  });

  // Handle Sort Toggle
  const handleSort = (key: string) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        if (prev.direction === 'asc') return { key, direction: 'desc' };
        if (prev.direction === 'desc') return { key: null, direction: null };
      }
      return { key, direction: 'asc' };
    });
  };

  // Filter & Search data
  const processedData = useMemo(() => {
    let result = [...data];

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((item) => {
        if (searchKeys.length > 0) {
          return searchKeys.some((k) => {
            const val = item[k as string];
            return val !== undefined && val !== null && String(val).toLowerCase().includes(q);
          });
        }
        // Fallback: search all values in the object
        return Object.values(item).some((val) =>
          val !== undefined && val !== null && String(val).toLowerCase().includes(q)
        );
      });
    }

    // Sorting
    if (sortConfig.key && sortConfig.direction) {
      const { key, direction } = sortConfig;
      result.sort((a, b) => {
        const valA = a[key];
        const valB = b[key];
        if (valA === valB) return 0;
        if (valA === undefined || valA === null) return 1;
        if (valB === undefined || valB === null) return -1;

        if (typeof valA === 'number' && typeof valB === 'number') {
          return direction === 'asc' ? valA - valB : valB - valA;
        }

        const comp = String(valA).localeCompare(String(valB));
        return direction === 'asc' ? comp : -comp;
      });
    }

    return result;
  }, [data, searchQuery, searchKeys, sortConfig]);

  // Pagination calculation
  const totalItems = processedData.length;
  const totalPages = pagination ? Math.max(1, Math.ceil(totalItems / pageSize)) : 1;

  // Reset page to 1 when search query, raw data length, or filter options change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, data.length, filters.map((f) => f.value).join('-')]);

  // Ensure currentPage is always clamped within [1, totalPages]
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    } else if (currentPage < 1) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedData = useMemo(() => {
    if (!pagination) return processedData;
    const startIdx = (validCurrentPage - 1) * pageSize;
    return processedData.slice(startIdx, startIdx + pageSize);
  }, [processedData, pagination, validCurrentPage, pageSize]);

  // Accurate Item Counts for the footer
  const fromItem = totalItems === 0 ? 0 : (validCurrentPage - 1) * pageSize + 1;
  const toItem = Math.min(totalItems, validCurrentPage * pageSize);

  return (
    <div className={cn('space-y-3.5', className)}>
      {/* Search and Filters Bar */}
      {(searchable || filters.length > 0 || extraHeaderControls) && (
        <FilterBar
          searchQuery={searchQuery}
          onSearchChange={searchable ? setSearchQuery : undefined}
          searchPlaceholder={searchPlaceholder}
          selects={filters}
          hasActiveFilters={hasActiveFilters || Boolean(searchQuery)}
          onReset={() => {
            setSearchQuery('');
            setCurrentPage(1);
            if (onResetFilters) onResetFilters();
          }}
          extraContent={extraHeaderControls}
        />
      )}

      {/* Main Table Card */}
      <div className="bg-surface rounded-xl border border-border shadow-xs overflow-hidden">
        {/* Table View States */}
        {isLoading ? (
          <div className="p-6">
            <LoadingState rows={pageSize} />
          </div>
        ) : isError ? (
          <div className="p-6">
            <ErrorState message={errorMessage} onRetry={onRetry} />
          </div>
        ) : paginatedData.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={emptyTitle}
              description={emptyDescription}
              icon={emptyIcon}
              actionText={
                searchQuery || hasActiveFilters
                  ? language === 'ar'
                    ? 'إعادة ضبط البحث والتصفية'
                    : 'Clear Search & Filters'
                  : undefined
              }
              onAction={
                searchQuery || hasActiveFilters
                  ? () => {
                      setSearchQuery('');
                      setCurrentPage(1);
                      if (onResetFilters) onResetFilters();
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-border text-xs font-bold text-primary uppercase tracking-wider">
                  {columns.map((col) => {
                    const isSorted = sortConfig.key === col.key;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        className={cn(
                          'py-3.5 px-4 select-none whitespace-nowrap',
                          col.align === 'center'
                            ? 'text-center'
                            : col.align === 'end'
                            ? 'text-end'
                            : 'text-start',
                          col.sortable ? 'cursor-pointer hover:bg-slate-100/80 transition' : '',
                          col.className
                        )}
                        onClick={col.sortable ? () => handleSort(col.key) : undefined}
                      >
                        <div
                          className={cn(
                            'inline-flex items-center gap-1.5',
                            col.align === 'center'
                              ? 'justify-center'
                              : col.align === 'end'
                              ? 'justify-end'
                              : 'justify-start'
                          )}
                        >
                          <span>{col.header}</span>
                          {col.sortable && (
                            <span className="text-text-muted">
                              {isSorted ? (
                                sortConfig.direction === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5 text-secondary" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5 text-secondary" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3.5 h-3.5 opacity-40 hover:opacity-100" />
                              )}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {paginatedData.map((row, idx) => {
                  const key = keyExtractor(row);
                  return (
                    <tr
                      key={key}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        'hover:bg-slate-50/70 transition-colors',
                        onRowClick ? 'cursor-pointer' : '',
                        idx % 2 === 1 ? 'bg-slate-50/20' : 'bg-surface'
                      )}
                    >
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            'py-3.5 px-4 align-middle',
                            col.align === 'center'
                              ? 'text-center'
                              : col.align === 'end'
                              ? 'text-end'
                              : 'text-start',
                            col.className
                          )}
                        >
                          {col.render ? col.render(row, idx) : (row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {pagination && !isLoading && !isError && totalItems > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50/50 border-t border-border text-xs text-text-muted">
            {/* Range and Total Counts with Bidi Isolation */}
            <div className="flex items-center gap-1.5">
              {language === 'ar' ? (
                <span className="inline-flex items-center gap-1">
                  <span>عرض</span>
                  <strong className="text-text font-semibold px-0.5"><bdi dir="ltr">{fromItem}</bdi></strong>
                  <span>إلى</span>
                  <strong className="text-text font-semibold px-0.5"><bdi dir="ltr">{toItem}</bdi></strong>
                  <span>من أصل</span>
                  <strong className="text-text font-semibold px-0.5"><bdi dir="ltr">{totalItems}</bdi></strong>
                  <span>سجل</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <span>Showing</span>
                  <strong className="text-text font-semibold">{fromItem}</strong>
                  <span>to</span>
                  <strong className="text-text font-semibold">{toItem}</strong>
                  <span>of</span>
                  <strong className="text-text font-semibold">{totalItems}</strong>
                  <span>records</span>
                </span>
              )}
            </div>

            {/* Page Navigation Controls */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={validCurrentPage === 1}
                className="p-1.5 rounded-md border border-border bg-surface text-text hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
                aria-label="First page"
              >
                <ChevronsLeft className="w-4 h-4 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={validCurrentPage === 1}
                className="p-1.5 rounded-md border border-border bg-surface text-text hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>

              {/* Page Number indicator strictly wrapped with dir="ltr" to prevent RTL bidi reversing */}
              <span
                dir="ltr"
                className="px-3 py-1 font-semibold text-primary inline-flex items-center justify-center min-w-[50px] select-none"
              >
                <bdi>{validCurrentPage}</bdi>
                <span className="mx-1 text-slate-400">/</span>
                <bdi>{totalPages}</bdi>
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={validCurrentPage === totalPages}
                className="p-1.5 rounded-md border border-border bg-surface text-text hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={validCurrentPage === totalPages}
                className="p-1.5 rounded-md border border-border bg-surface text-text hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
                aria-label="Last page"
              >
                <ChevronsRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
