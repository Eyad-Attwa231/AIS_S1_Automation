import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import React from 'react'

interface EmptyStateProps {
  title?: string
  description?: string
  action?: { label: string; onClick: () => void }
  icon?: React.ReactNode
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="mb-4 text-5xl text-muted/40">
        {icon ?? '📭'}
      </div>
      <h3 className="text-lg font-semibold text-text">{title ?? t('components.noData')}</h3>
      <p className="mt-1 text-sm text-muted max-w-sm">{description ?? t('components.noDataDescription')}</p>
      {action && (
        <div className="mt-6">
          <Button variant="primary" onClick={action.onClick}>{action.label}</Button>
        </div>
      )}
    </div>
  )
}
