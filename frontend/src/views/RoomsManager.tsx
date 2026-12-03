import { CatalogueDelete } from '../components/ui/CatalogueDelete'
import { ApiUserContext } from '../lib/api'
import { ViewSettings } from '../components/ui/ViewSettings'
import { useViewSettings } from '../lib/useViewSettings'
import { useToast } from '../lib/toast'
import { useTranslation } from 'react-i18next'
import { useContext, useState } from 'react'
import { DoorOpen, ListChecks, MoreHorizontal, Pencil, Plus } from 'lucide-react'
import { AnchoredPopover } from '../components/ui/AnchoredPopover'
import { RoomIcon } from '../components/RoomIcon'
import { useRoomsAll, useUpdateRoom, type Room } from '../lib/tasks'
import { RefCreateSheet } from './RefCreateSheet'

type RoomsManagerProps = {
  householdId: string
}

export function RoomsManager({ householdId }: RoomsManagerProps) {
  const { t } = useTranslation()
  const notify = useToast()
  const roomsQuery = useRoomsAll(householdId)
  const updateMutation = useUpdateRoom(householdId)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [removing, setRemoving] = useState<Room | null>(null)
  const [editing, setEditing] = useState<Room | null>(null)

  const actor = useContext(ApiUserContext)
  const [compact, setCompact] = useViewSettings('homescore:room-view:v1:' + JSON.stringify([householdId, actor]), false, (stored) => stored === 'true')
  const rooms = roomsQuery.data ?? []

  const openCreate = () => {
    setEditing(null)
    setSheetOpen(true)
  }

  const openEdit = (room: Room) => {
    setEditing(room)
    setSheetOpen(true)
  }

  const closeSheet = () => {
    setSheetOpen(false)
    setEditing(null)
  }

  const handleToggle = (room: Room) => {
    updateMutation.mutate({ roomId: room.id, patch: { is_active: !room.is_active } }, {
      onSuccess: () => notify({ text: t('catalog.roomSaved') }),
      onError: () => notify({ text: t('catalog.saveFailed'), variant: 'error' }),
    })
  }

  return (
    <div className={compact ? "task-catalog room-view-compact" : "task-catalog"}>
      {(rooms.length > 0 || !roomsQuery.isSuccess) && <div className="catalog-toolbar">
        {rooms.length > 0 && <ViewSettings reset={() => setCompact(false)}>
          <label><input type="checkbox" checked={compact} onChange={(event) => setCompact(event.target.checked)} />{t('catalog.compact')}</label>
        </ViewSettings>}
        <button className="primary-button catalog-add" type="button" aria-label={t('catalog.addRoom')} onClick={openCreate}>
          <Plus aria-hidden="true" />
          <span className="catalog-add-full">{t('catalog.addRoom')}</span>
          <span className="catalog-add-short">{t('common.add')}</span>
        </button>
      </div>}

      {roomsQuery.isLoading ? (
        <p className="catalog-status">{t('catalog.loadingRooms')}</p>
      ) : roomsQuery.isError ? (
        <p className="form-error">{t('catalog.roomLoadFailed')}</p>
      ) : rooms.length === 0 ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>{t('catalog.noRooms')}</h3>
          <p>{t('catalog.firstRoomHint')}</p>
          <div className="catalog-empty-actions">
            <button className="primary-button" type="button" onClick={openCreate}>
              <DoorOpen aria-hidden="true" />
              <span>{t('catalog.firstRoom')}</span>
            </button>
          </div>
        </article>
      ) : (
        <ul className="task-list" aria-label={t('catalog.roomList')}>
          {rooms.map((room) => (
            <li
              key={room.id}
              className={room.is_active ? 'task-item' : 'task-item is-archived'}
            >
              <div className="task-main task-main-with-icon">
                <RoomIcon icon={room.icon} decorative />
                <div className="task-main-copy">
                  <div className="task-headline">
                    <h3>{room.name}</h3>
                    {!room.is_active && <small>{t('common.disabledNeutral')}</small>}
                  </div>

                </div>
              </div>
              <div className="task-actions">
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t('common.edit') + ' · ' + room.name}
                  onClick={() => openEdit(room)}
                >
                  <Pencil aria-hidden="true" />
                </button>
                <AnchoredPopover trigger={<MoreHorizontal />} label={t('catalog.moreFor', { name: room.name })} iconOnly>
                  {(close) => <><button disabled={updateMutation.isPending} onClick={() => { close(); handleToggle(room) }}>
                    {room.is_active ? t('common.disable') : t('common.enable')}
                  </button>
                  <button type="button" onClick={() => { close(); setRemoving(room) }}>{t('catalogueDeletion.delete')}</button></>}
                </AnchoredPopover>
              </div>
            </li>
          ))}
        </ul>
      )}

      {removing && <CatalogueDelete resource="rooms" id={removing.id} name={removing.name} onClose={() => setRemoving(null)} />}
      {sheetOpen && (
        <RefCreateSheet
          kind="room"
          householdId={householdId}
          onClose={closeSheet}
          editing={editing ? { type: 'room', record: editing } : null}
        />
      )}
    </div>
  )
}
