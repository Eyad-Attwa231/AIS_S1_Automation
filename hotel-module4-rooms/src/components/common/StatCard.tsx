import React from 'react';
import { cn } from '../../lib/utils';

export interface StatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  accentColor?: 'primary' | 'secondary' | 'available' | 'occupied' | 'dirty' | 'cleaning' | 'ready' | 'maintenance' | 'default';
  onClick?: () => void;
  className?: string;
  isActive?: boolean;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  accentColor = 'default',
  onClick,
  className = '',
  isActive = false,
}) => {
  const getAccentStyles = () => {
    switch (accentColor) {
      case 'available':
      case 'ready':
        return {
          borderStart: 'border-s-4 border-s-emerald-500',
          iconBg: 'bg-emerald-50 text-emerald-600',
        };
      case 'cleaning':
        return {
          borderStart: 'border-s-4 border-s-blue-500',
          iconBg: 'bg-blue-50 text-blue-600',
        };
      case 'dirty':
        return {
          borderStart: 'border-s-4 border-s-amber-600',
          iconBg: 'bg-amber-50 text-amber-700',
        };
      case 'maintenance':
        return {
          borderStart: 'border-s-4 border-s-rose-600',
          iconBg: 'bg-rose-50 text-rose-600',
        };
      case 'occupied':
        return {
          borderStart: 'border-s-4 border-s-[#16324F]',
          iconBg: 'bg-[#16324F]/10 text-[#16324F]',
        };
      case 'secondary':
        return {
          borderStart: 'border-s-4 border-s-secondary',
          iconBg: 'bg-secondary/10 text-secondary',
        };
      case 'primary':
        return {
          borderStart: 'border-s-4 border-s-primary',
          iconBg: 'bg-primary/10 text-primary',
        };
      default:
        return {
          borderStart: 'border-s-4 border-s-slate-300',
          iconBg: 'bg-slate-100 text-slate-600',
        };
    }
  };

  const accentStyles = getAccentStyles();

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative bg-surface rounded-xl p-5 border border-border shadow-xs transition-all duration-200',
        accentStyles.borderStart,
        onClick ? 'cursor-pointer hover:shadow-md hover:border-slate-300 active:scale-[0.99]' : '',
        isActive ? 'ring-2 ring-secondary/50 bg-secondary/5' : '',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted truncate mb-1">
            {title}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl md:text-3xl font-extrabold text-primary tracking-tight">
              {typeof value === 'string' && value.includes('/') ? (
                <bdi dir="ltr">{value}</bdi>
              ) : (
                value
              )}
            </span>
            {trend && (
              <span
                className={cn(
                  'text-xs font-medium inline-flex items-center px-1.5 py-0.5 rounded',
                  trend.isPositive ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
                )}
              >
                {trend.value}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-text-muted mt-1.5 line-clamp-1">{subtitle}</p>}
        </div>

        {icon && (
          <div className={cn('p-3 rounded-xl shrink-0 transition-transform', accentStyles.iconBg)}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
};
