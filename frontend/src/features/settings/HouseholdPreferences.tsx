import { useToast } from '../../lib/toast'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../../lib/api'
import { useScores } from '../../lib/weekScore'
import { categoryName, useCategories } from '../../lib/tasks'

export function HouseholdPreferences({ owner }: { owner: boolean }) {
  const { t } = useTranslation()
  const notify = useToast()
  const scores = useScores()
  const categories = useCategories('home')
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (category: string) => api('/household/preferences', 'PUT', { category }),
    onSuccess: () => {
      notify({ text: t('settings.preferenceSaved') })
      return cache.invalidateQueries({ queryKey: ['scores'] })
    },
  })
  return (
    <section className="preference">
      <h3>{t('settings.secondaryScore')}</h3>
      <p>
        {t('settings.secondaryExplanation')}
      </p>
      {scores.isSuccess && categories.isSuccess ? (
        owner ? (
          <label>
            {t('settings.excludedCategory')}
            <select
              value={scores.data.excludedCategory}
              disabled={save.isPending}
              onChange={(e) => save.mutate(e.target.value)}
            >
              <option value="">{t('settings.disableSecondary')}</option>
              {categories.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{scores.data.excludedCategoryName || t('settings.secondaryDisabled')}</strong>
        )
      ) : (
        <p>{scores.isError || categories.isError ? t('settings.preferencesFailed') : t('common.loadingEllipsis')}</p>
      )}
      {save.isError && <p role="alert">{errorMessage(save.error, t('settings.preferenceSaveFailed'))}</p>}
    </section>
  )
}
