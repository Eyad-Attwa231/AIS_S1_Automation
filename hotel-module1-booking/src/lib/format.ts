export const CURRENCY_SYMBOL = '$'

export function formatPrice(amount: number): string {
  if (isNaN(amount)) return `${CURRENCY_SYMBOL}0`
  return `${CURRENCY_SYMBOL}${Number(amount).toLocaleString()}`
}

export function formatDate(dateInput: string | Date, lang: string = 'en'): string {
  try {
    const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
    if (isNaN(date.getTime())) return String(dateInput)

    const locale = lang === 'ar' ? 'ar-EG' : 'en-US'
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date)
  } catch {
    return String(dateInput)
  }
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  try {
    const start = new Date(checkIn)
    const end = new Date(checkOut)
    const diffTime = end.getTime() - start.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
    return Math.max(1, diffDays)
  } catch {
    return 1
  }
}
