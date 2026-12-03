import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api, errorMessage } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Dialog } from './Dialog'

export function CatalogueDelete({ resource, id, name, onClose }: {
  resource: 'tasks' | 'rooms' | 'categories'; id: string; name: string; onClose: () => void
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const remove = useMutation({
    mutationFn: () => api('/' + resource + '/' + encodeURIComponent(id), 'DELETE'),
    onSuccess: async () => {
      onClose()
      notify({ text: t('catalogueDeletion.removed', { name }) })
      await cache.invalidateQueries()
    },
  })
  return <Dialog title={t('catalogueDeletion.deleteName', { name })} onClose={onClose} pending={remove.isPending}>
    <div className="sheet-body">
      <p>{t('catalogueDeletion.effects.' + resource)}</p>
      {remove.isError && <p className="form-error" role="alert">{errorMessage(remove.error, t('catalogueDeletion.failed'))}</p>}
      <div className="sheet-actions">
        <button type="button" disabled={remove.isPending} onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
          <Trash2 size={17} aria-hidden="true" />{t('catalogueDeletion.delete')}
        </button>
      </div>
    </div>
  </Dialog>
}
