import React from 'react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../context/LanguageContext';

export interface StatusBadgeProps {
  status: string;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className }) => {
  const { t } = useLanguage();
  const normalized = (status || '').toLowerCase().trim();

  // Color mapping strictly matching Hotel UI Standards & Shared Contract
  let colorStyles = 'bg-gray-100 text-gray-700 border-gray-300'; // Default gray for unknown/inactive

  // Green: completed, confirmed, ready, resolved, available, checked_out
  if (['completed', 'confirmed', 'ready', 'resolved', 'available', 'checked_out'].includes(normalized)) {
    colorStyles = 'bg-green-50 text-green-700 border-green-300';
  }
  // Amber: pending, new
  else if (['pending', 'new'].includes(normalized)) {
    colorStyles = 'bg-amber-50 text-amber-700 border-amber-300';
  }
  // Blue: in_progress, processing, assigned, classified, cleaning, checked_in
  else if (['in_progress', 'processing', 'assigned', 'classified', 'cleaning', 'checked_in'].includes(normalized)) {
    colorStyles = 'bg-blue-50 text-blue-700 border-blue-300';
  }
  // Red: cancelled, urgent, maintenance
  else if (['cancelled', 'urgent', 'maintenance'].includes(normalized)) {
    colorStyles = 'bg-red-50 text-red-700 border-red-300';
  }
  // Dark Amber: dirty
  else if (normalized === 'dirty') {
    colorStyles = 'bg-amber-100 text-amber-900 border-amber-400';
  }
  // Primary Navy: occupied
  else if (normalized === 'occupied') {
    colorStyles = 'bg-[#16324F] text-white border-[#16324F]';
  }
  // Active
  else if (normalized === 'active') {
    colorStyles = 'bg-green-50 text-green-700 border-green-300';
  }

  const translationKey = `status.${normalized}`;
  const label = t(translationKey) !== translationKey ? t(translationKey) : status;

  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors',
        colorStyles,
        className
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full mr-1.5 rtl:mr-0 rtl:ml-1.5 bg-current opacity-75" />
      {label}
    </span>
  );
};
