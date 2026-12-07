import React from 'react'

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
}

export function FormInput({ label, error, hint, id, className = '', ...rest }: FormInputProps) {
  const inputId = id ?? `input-${label?.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-text">
          {label}
        </label>
      )}
      <input
        id={inputId}
        {...rest}
        className={[
          'w-full rounded-lg border px-3 py-2 text-sm text-text placeholder:text-muted',
          'bg-surface outline-none transition-colors',
          'focus:ring-2 focus:ring-secondary focus:border-secondary',
          error
            ? 'border-danger focus:ring-danger focus:border-danger'
            : 'border-border',
          className,
        ].join(' ')}
      />
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}
