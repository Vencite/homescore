import { useState } from 'react'
import { DoorOpen, ListChecks, Pencil, Plus, Power } from 'lucide-react'
import { RoomIcon } from '../components/RoomIcon'
import { useRoomsAll, useUpdateRoom, type Room } from '../lib/tasks'
import { RefCreateSheet } from './RefCreateSheet'

type RoomsManagerProps = {
  householdId: string
  isDesktop: boolean
}

export function RoomsManager({ householdId, isDesktop }: RoomsManagerProps) {
  const roomsQuery = useRoomsAll(householdId)
  const updateMutation = useUpdateRoom(householdId)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<Room | null>(null)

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
    updateMutation.mutate({ roomId: room.id, patch: { is_active: !room.is_active } })
  }

  return (
    <div className="task-catalog">
      <div className="catalog-toolbar">
        <button className="primary-button catalog-add" type="button" onClick={openCreate}>
          <Plus aria-hidden="true" />
          <span>Dodaj pomieszczenie</span>
        </button>
      </div>

      {roomsQuery.isLoading ? (
        <p className="catalog-status">Ładowanie pomieszczeń…</p>
      ) : roomsQuery.isError ? (
        <p className="form-error">Nie udało się pobrać pomieszczeń.</p>
      ) : rooms.length === 0 ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>Brak pomieszczeń</h3>
          <p>Dodaj pierwsze pomieszczenie, żeby przypisywać do niego zadania.</p>
          <div className="catalog-empty-actions">
            <button className="primary-button" type="button" onClick={openCreate}>
              <DoorOpen aria-hidden="true" />
              <span>Dodaj pierwsze pomieszczenie</span>
            </button>
          </div>
        </article>
      ) : (
        <ul className="task-list" aria-label="Lista pomieszczeń">
          {rooms.map((room) => (
            <li
              key={room.id}
              className={room.is_active ? 'task-item' : 'task-item is-archived'}
            >
              <div className="task-main task-main-with-icon">
                <RoomIcon icon={room.icon} label={room.name} />
                <div className="task-main-copy">
                  <div className="task-headline">
                    <h3>{room.name}</h3>
                    <span className="points-pill">{room.is_active ? 'Aktywne' : 'Wyłączone'}</span>
                  </div>
                  <ul className="task-meta">
                    <li>{room.icon ? 'Wybrana ikona pomieszczenia' : 'Ikona domyślna'}</li>
                  </ul>
                </div>
              </div>
              <div className="task-actions">
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Edytuj nazwę i ikonę pomieszczenia"
                  title="Edytuj"
                  onClick={() => openEdit(room)}
                >
                  <Pencil aria-hidden="true" />
                </button>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={room.is_active ? 'Wyłącz pomieszczenie' : 'Włącz pomieszczenie'}
                  title={room.is_active ? 'Wyłącz' : 'Włącz'}
                  disabled={updateMutation.isPending}
                  onClick={() => handleToggle(room)}
                >
                  <Power aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {sheetOpen && (
        <RefCreateSheet
          kind="room"
          householdId={householdId}
          isDesktop={isDesktop}
          onClose={closeSheet}
          editing={editing ? { type: 'room', record: editing } : null}
        />
      )}
    </div>
  )
}
