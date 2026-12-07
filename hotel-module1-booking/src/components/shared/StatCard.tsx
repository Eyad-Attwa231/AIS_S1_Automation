import React from 'react'

interface StatCardProps {
  title: string
  value: string | number
  icon?: React.ReactNode
  trend?: { value: string; positive: boolean }
  className?: string
}

export function StatCard({ title, value, icon, trend, className = '' }: StatCardProps) {
  return (
    <div className={['bg-surface rounded-2xl shadow-sm border border-border p-6', className].join(' ')}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <p className="text-sm text-muted font-medium">{title}</p>
          <p className="mt-1 text-3xl font-bold text-text">{value}</p>
          {trend && (
            <p className={['mt-2 text-xs font-medium', trend.positive ? 'text-success' : 'text-danger'].join(' ')}>
              {trend.positive ? '▲' : '▼'} {trend.value}
            </p>
          )}
        </div>
        {icon && (
          <div className="shrink-0 w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary text-xl">
            {icon}
          </div>
        )}
      </div>
    </div>
  )
}
