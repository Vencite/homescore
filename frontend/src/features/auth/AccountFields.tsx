import { useTranslation } from 'react-i18next'

export function AccountFields() {
  const { t } = useTranslation()
  return (
    <>
      <label className="field">
        {t('common.firstName')}
        <input autoComplete="name" name="name" required maxLength={120} />
      </label>
      <label className="field">
        {t('common.email')}
        <input autoComplete="email" name="email" type="email" required maxLength={254} />
      </label>
      <label className="field">
        {t('common.passwordHint')}
        <input autoComplete="new-password" name="password" type="password" required minLength={12} />
      </label>
    </>
  )
}
