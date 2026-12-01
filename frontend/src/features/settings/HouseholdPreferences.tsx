import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../../lib/api'
import { useScores } from '../../lib/weekScore'
import { useCategories } from '../../lib/tasks'

export function HouseholdPreferences({ owner }: { owner: boolean }) {
  const scores = useScores()
  const categories = useCategories('home')
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (category: string) => api('/household/preferences', 'PUT', { category }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['scores'] }),
  })
  return (
    <section className="preference">
      <h3>Dodatkowy wynik</h3>
      <p>
        Obok sumy punktów możesz pokazać wynik z pominięciem jednej kategorii. Wybór obowiązuje oboje
        domowników i nie zmienia celu tygodnia.
      </p>
      {scores.isSuccess && categories.isSuccess ? (
        owner ? (
          <label>
            Pomiń w dodatkowym wyniku
            <select
              value={scores.data.excludedCategory}
              disabled={save.isPending}
              onChange={(e) => save.mutate(e.target.value)}
            >
              <option value="">Wyłącz dodatkowy wynik</option>
              {categories.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{scores.data.excludedCategoryName || 'Wyłączony'}</strong>
        )
      ) : (
        <p>{scores.isError || categories.isError ? 'Nie udało się pobrać preferencji.' : 'Ładowanie…'}</p>
      )}
      {save.isError && <p role="alert">{errorMessage(save.error, 'Nie udało się zapisać ustawienia.')}</p>}
      {save.isSuccess && <small role="status">Zapisano ustawienie gospodarstwa.</small>}
    </section>
  )
}
