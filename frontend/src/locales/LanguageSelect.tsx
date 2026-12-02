import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { isLanguage, languages, type Language } from './language'

export function LanguageSelect({
  label,
  value,
  onChange,
  inherit = false,
  disabled = false,
}: {
  label: string
  value: Language | ''
  onChange: (locale: Language | '') => void
  inherit?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const labelId = useId()
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      <select aria-labelledby={labelId} value={value} disabled={disabled} onChange={(event) => {
        const locale = event.target.value
        if (isLanguage(locale) || (inherit && locale === '')) onChange(locale)
      }}>
        {inherit && <option value="">{t('settings.inheritLanguage')}</option>}
        {Object.entries(languages).map(([locale, { label }]) => (
          <option key={locale} value={locale} lang={locale}>{label}</option>
        ))}
      </select>
    </label>
  )
}
