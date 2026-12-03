import React from 'react';
import { cn } from '../../lib/utils';

export interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  className,
}) => {
  return (
    <div
      className={cn(
        'bg-surface rounded-xl border border-border p-6 shadow-sm hover:shadow-md transition-shadow duration-200',
        className
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            {title}
          </p>
          <h3 className="text-3xl font-bold text-text-main mt-2">
            {value}
          </h3>
          {subtitle && (
            <p className="text-xs text-text-muted mt-1">
              {subtitle}
            </p>
          )}
          {trend && (
            <div className="flex items-center mt-3 text-xs font-medium">
              <span
                className={cn(
                  'inline-flex items-center px-1.5 py-0.5 rounded',
                  trend.isPositive
                    ? 'text-green-700 bg-green-50'
                    : 'text-red-700 bg-red-50'
                )}
              >
                {trend.value}
              </span>
            </div>
          )}
        </div>
        {icon && (
          <div className="p-3 rounded-lg bg-[#16324F]/5 text-primary border border-border">
            {icon}
          </div>
        )}
      </div>
    </div>
  );
};
