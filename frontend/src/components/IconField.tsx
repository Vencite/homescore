import { lazy, Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RoomIcon } from './RoomIcon'

const IconOptions = lazy(() => import('./IconPicker').then(module => ({ default: module.IconOptions })))

export function IconField({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const trigger = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  return <fieldset className="icon-picker">
    <legend>{t('common.icon')}</legend>
    <div className="toolbar">
      {value ? <><RoomIcon icon={value} decorative /><span>{value.replace(/^mdi:/, '')}</span></> : <span>{t('catalog.noIcon')}</span>}
      {value && <button type="button" disabled={disabled} onClick={() => { onChange(''); trigger.current?.focus() }}>{t('common.clear')}</button>}
    </div>
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary ref={trigger}>{t('icons.choose')}</summary>
      {open && <Suspense fallback={<p role="status">{t('common.loadingEllipsis')}</p>}>
        <IconOptions value={value} onChange={onChange} disabled={disabled} />
      </Suspense>}
    </details>
  </fieldset>
}
