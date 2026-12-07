import React from 'react';
import { RoomStatus } from '../../types/hms';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../context/LanguageContext';

export interface StatusBadgeProps {
  status: RoomStatus | string;
  size?: 'sm' | 'md' | 'lg';
  showDot?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  showDot = true,
  className = '',
}) => {
  const { language } = useLanguage();

  // Normalize status to lowercase string
  const normalized = typeof status === 'string' ? status.trim().toLowerCase() : 'unknown';

  /**
   * StatusBadge colors specification:
   * green = ready, available, checked_out;
   * blue = cleaning (with enhanced high-contrast text);
   * dark orange = dirty;
   * red = maintenance;
   * navy (#16324F) = occupied, checked_in;
   * gray = unknown / other.
   */
  const getBadgeStyles = (val: string) => {
    switch (val) {
      case 'available':
      case 'ready':
      case 'checked_out':
        return {
          wrapper: 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700',
          dot: 'bg-emerald-600',
          borderInlineStart: 'border-s-emerald-600',
        };
      case 'confirmed':
        return {
          wrapper: 'bg-teal-50 text-teal-800 border-teal-300 font-semibold dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-700',
          dot: 'bg-teal-600',
          borderInlineStart: 'border-s-teal-600',
        };
      case 'pending':
        return {
          wrapper: 'bg-amber-50 text-amber-900 border-amber-300 font-semibold dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700',
          dot: 'bg-amber-500',
          borderInlineStart: 'border-s-amber-500',
        };
      case 'cleaning':
        // Enhanced high contrast: deep navy-blue text (#172554 / text-blue-950) on solid light blue background (#DBEAFE / bg-blue-100)
        return {
          wrapper: 'bg-blue-100 text-blue-950 border-blue-400 font-bold dark:bg-blue-950/90 dark:text-blue-100 dark:border-blue-600',
          dot: 'bg-blue-700 animate-pulse',
          borderInlineStart: 'border-s-blue-700',
        };
      case 'dirty':
        return {
          wrapper: 'bg-amber-50 text-amber-900 border-amber-300 font-semibold dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700',
          dot: 'bg-amber-600',
          borderInlineStart: 'border-s-amber-600',
        };
      case 'maintenance':
        return {
          wrapper: 'bg-rose-50 text-rose-800 border-rose-300 font-semibold dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-700',
          dot: 'bg-rose-600',
          borderInlineStart: 'border-s-rose-600',
        };
      case 'occupied':
      case 'checked_in':
        return {
          wrapper: 'bg-[#16324F]/10 text-[#16324F] border-[#16324F]/30 font-semibold dark:bg-[#16324F]/50 dark:text-blue-100 dark:border-[#16324F]',
          dot: 'bg-[#16324F]',
          borderInlineStart: 'border-s-[#16324F]',
        };
      default:
        return {
          wrapper: 'bg-slate-100 text-slate-700 border-slate-300 font-medium dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          dot: 'bg-slate-400',
          borderInlineStart: 'border-s-slate-400',
        };
    }
  };

  /**
   * Only ONE label based on current language (never both):
   * If Arabic: returns Arabic translation only.
   * If English: returns the exact lowercase raw value (e.g. available, checked_in, checked_out).
   */
  const getStatusLabel = (val: string): string => {
    if (language === 'ar') {
      const arabicLabels: Record<string, string> = {
        available: 'متاح',
        occupied: 'مشغول',
        dirty: 'متسخ',
        cleaning: 'قيد التنظيف',
        ready: 'جاهز',
        maintenance: 'صيانة',
        checked_in: 'تم الدخول',
        checked_out: 'تمت المغادرة',
        confirmed: 'مؤكد',
        pending: 'قيد الانتظار',
        cancelled: 'ملغي',
        unknown: 'غير محدد',
      };
      return arabicLabels[val] || val;
    }
    // English: return strictly raw lowercase value
    return val;
  };

  const styles = getBadgeStyles(normalized);

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 gap-1',
    md: 'text-xs md:text-sm px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3.5 py-1.5 gap-2',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border transition-colors shadow-2xs select-none',
        styles.wrapper,
        sizeClasses[size],
        className
      )}
      data-status={normalized}
    >
      {showDot && (
        <span
          className={cn('rounded-full shrink-0', styles.dot, {
            'w-1.5 h-1.5': size === 'sm',
            'w-2 h-2': size === 'md',
            'w-2.5 h-2.5': size === 'lg',
          })}
        />
      )}
      <span className="tracking-tight leading-none lowercase">
        {getStatusLabel(normalized)}
      </span>
    </span>
  );
};
