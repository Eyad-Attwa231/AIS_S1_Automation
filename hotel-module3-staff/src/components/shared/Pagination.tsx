import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  isAr?: boolean;
  className?: string;
}

function buildVisiblePages(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) {
    pages.push('ellipsis');
  }

  for (let p = start; p <= end; p++) {
    pages.push(p);
  }

  if (end < total - 1) {
    pages.push('ellipsis');
  }

  pages.push(total);
  return pages;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  isAr = false,
  className = '',
}) => {
  const safeTotalPages = Math.max(1, totalPages);
  if (safeTotalPages <= 1 && !totalItems) return null;

  const startItem =
    totalItems && totalItems > 0 && pageSize ? (currentPage - 1) * pageSize + 1 : null;
  const endItem =
    totalItems && totalItems > 0 && pageSize
      ? Math.min(currentPage * pageSize, totalItems)
      : null;

  const pageTokens = buildVisiblePages(currentPage, safeTotalPages);

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-white border-t border-[#E2E8F0] text-xs text-[#64748B] ${className}`}
    >
      <div>
        {startItem && endItem && totalItems ? (
          <span>
            {isAr ? (
              <>
                عرض <strong className="text-[#263445]">{startItem}</strong> إلى{' '}
                <strong className="text-[#263445]">{endItem}</strong> من أصل{' '}
                <strong className="text-[#263445]">{totalItems}</strong> عنصر
              </>
            ) : (
              <>
                Showing <strong className="text-[#263445]">{startItem}</strong> to{' '}
                <strong className="text-[#263445]">{endItem}</strong> of{' '}
                <strong className="text-[#263445]">{totalItems}</strong> entries
              </>
            )}
          </span>
        ) : (
          <span>
            {isAr
              ? `صفحة ${currentPage} من ${safeTotalPages}`
              : `Page ${currentPage} of ${safeTotalPages}`}
          </span>
        )}
      </div>

      {safeTotalPages > 1 && (
        <div className="flex items-center gap-1.5 flex-wrap justify-center">
          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[#E2E8F0] text-[#263445] hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            aria-label={isAr ? 'الصفحة السابقة' : 'Previous Page'}
          >
            {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          {pageTokens.map((token, idx) =>
            token === 'ellipsis' ? (
              <span key={`ellipsis-${idx}`} className="px-1.5 text-[#94A3B8] select-none">
                …
              </span>
            ) : (
              <button
                key={token}
                type="button"
                onClick={() => onPageChange(token)}
                aria-current={currentPage === token ? 'page' : undefined}
                className={`min-w-8 h-8 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  currentPage === token
                    ? 'bg-[#16324F] text-white'
                    : 'border border-[#E2E8F0] text-[#263445] hover:bg-[#F8FAFC]'
                }`}
              >
                {token}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage >= safeTotalPages}
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[#E2E8F0] text-[#263445] hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            aria-label={isAr ? 'الصفحة التالية' : 'Next Page'}
          >
            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      )}
    </div>
  );
};

export default Pagination;
