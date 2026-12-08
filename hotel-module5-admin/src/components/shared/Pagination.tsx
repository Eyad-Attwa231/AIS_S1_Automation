import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  className,
}) => {
  const { direction } = useLanguage();

  if (totalPages <= 1) return null;

  return (
    <div
      className={cn(
        'flex items-center justify-between px-4 py-3 bg-surface border-t border-border sm:px-6 rounded-b-xl',
        className
      )}
    >
      <div className="flex items-center text-xs text-text-muted">
        <span>
          Page <strong className="text-text-main">{currentPage}</strong> of{' '}
          <strong className="text-text-main">{totalPages}</strong>
        </span>
      </div>

      <div className="flex items-center space-x-2 rtl:space-x-reverse">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="p-1.5 rounded-lg border border-border text-text-main hover:bg-background disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {direction === 'rtl' ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        <span className="text-xs font-semibold px-2 text-text-main">
          {currentPage}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="p-1.5 rounded-lg border border-border text-text-main hover:bg-background disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {direction === 'rtl' ? (
            <ChevronLeft className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
};
