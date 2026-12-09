export function formatCurrency(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

export function formatDate(value: string | Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(typeof value === 'string' ? new Date(value) : value)
}

export function formatDateTime(value: string): string {
  return formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatTime(value: string, timeZone?: string): string {
  return formatDate(value, { timeStyle: 'short', ...(timeZone ? { timeZone } : {}) })
}
