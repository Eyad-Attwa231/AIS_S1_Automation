import React from 'react';
import { Search, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder,
  className,
}) => {
  const { t } = useLanguage();

  return (
    <div className={cn('relative w-full max-w-sm', className)}>
      <div className="absolute inset-y-0 left-0 rtl:left-auto rtl:right-0 pl-3 rtl:pl-0 rtl:pr-3 flex items-center pointer-events-none text-text-muted">
        <Search className="w-4 h-4" />
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || t('action.search')}
        className={cn(
          'w-full pl-9 pr-8 rtl:pl-8 rtl:pr-9 py-2 text-sm bg-surface rounded-lg border border-border text-text-main placeholder:text-text-muted/60',
          'focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary transition-all'
        )}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 rtl:right-auto rtl:left-0 pr-2.5 rtl:pr-0 rtl:pl-2.5 flex items-center text-text-muted hover:text-text-main"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
