import { formattingLocale } from '../../locales/language'

export function maintenanceDate(value: string | null, zone?: string) {
  if (!value) return '—'
  return new Date(value).toLocaleString(formattingLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: zone === 'Local' ? undefined : zone })
}
