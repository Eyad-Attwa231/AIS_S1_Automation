import React from 'react';
import { Search, X, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterSelect {
  key: string;
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
}

export interface FilterBarProps {
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  selects?: FilterSelect[];
  onReset?: () => void;
  hasActiveFilters?: boolean;
  extraContent?: React.ReactNode;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery = '',
  onSearchChange,
  searchPlaceholder,
  selects = [],
  onReset,
  hasActiveFilters = false,
  extraContent,
  className = '',
}) => {
  const { language } = useLanguage();

  return (
    <div
      className={`bg-surface p-4 rounded-xl border border-border shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 ${className}`}
    >
      {/* Search Input Box */}
      {onSearchChange && (
        <div className="relative flex-1 min-w-[220px]">
          <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-text-muted">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              searchPlaceholder ||
              (language === 'ar' ? 'البحث السريع...' : 'Quick search by keyword...')
            }
            className="w-full ps-9 pe-9 py-2 text-sm bg-background/50 border border-border rounded-lg text-text placeholder-text-muted/70 focus:outline-hidden focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute inset-y-0 end-0 flex items-center pe-3 text-text-muted hover:text-text transition"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Filter Selects & Extra Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        {selects.map((select) => (
          <div key={select.key} className="min-w-[130px]">
            <select
              value={select.value}
              onChange={(e) => select.onChange(e.target.value)}
              className="w-full py-2 px-3 text-xs md:text-sm bg-background/50 border border-border rounded-lg text-text focus:outline-hidden focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition cursor-pointer font-medium"
            >
              {select.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ))}

        {hasActiveFilters && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition focus:ring-2 focus:ring-rose-400"
            title={language === 'ar' ? 'مسح الفلاتر' : 'Reset filters'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'إعادة ضبط' : 'Reset'}</span>
          </button>
        )}

        {extraContent}
      </div>
    </div>
  );
};
