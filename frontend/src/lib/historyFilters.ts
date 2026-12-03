import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from './api'
import { categoryName, useCategoriesAll, useRoomsAll } from './tasks'

type Reference = { id: string; name: string }
type Snapshots = { rooms: Reference[]; categories: Reference[] }

export function useHistoryFilters(householdId: string, enabled: boolean) {
  const { t, i18n } = useTranslation()
  const rooms = useRoomsAll(householdId)
  const categories = useCategoriesAll(householdId)
  const snapshots = useQuery({
    queryKey: ['taskLogs', 'filters', householdId],
    queryFn: () => api<Snapshots>('/completions/filters'),
    enabled,
  })
  const compare = new Intl.Collator(i18n.language).compare
  const combine = (live: Reference[] = [], historical: Reference[] = [], liveLoaded = false) => {
    const ids = new Set(live.map((row) => row.id))
    return [...live, ...historical.filter((row) => !ids.has(row.id)).map((row) => ({
      ...row, name: liveLoaded ? t('history.snapshotReference', { name: row.name }) : row.name,
    }))].sort((a, b) => compare(a.name, b.name))
  }
  const queries = [snapshots, rooms, categories]
  return {
    rooms: combine(rooms.data, snapshots.data?.rooms, rooms.isSuccess),
    categories: combine(categories.data?.map((row) => ({ id: row.id, name: categoryName(row) })), snapshots.data?.categories, categories.isSuccess),
    pending: queries.some(query => query.isPending),
    failed: queries.some(query => query.isError),
    retry: () => { for (const query of queries) if (query.isError) void query.refetch() },
  }
}
