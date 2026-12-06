import { useState } from 'react'
import { MapPin } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getApiUser } from '../../lib/api'
import type { Identity } from './expenses'
import { canLocate, locationEnabled, requestDevicePosition, storeLocationPreference, type ExpenseLocation, type LocationStatus } from './location'

export function ExpenseLocationSettings({ identity }: { identity: Identity }) {
  const { t } = useTranslation()
  const [enabled, setEnabled] = useState(() => locationEnabled(identity))
  const [status, setStatus] = useState<LocationStatus>('idle')

  async function enable() {
    if (getApiUser() !== identity.actor) return
    storeLocationPreference(identity, true)
    setEnabled(true)
    setStatus('pending')
    const result = await requestDevicePosition()
    if (getApiUser() === identity.actor && locationEnabled(identity)) setStatus('location' in result ? 'ready' : result.error)
  }

  return <section className="stack">
    <h3>{t('expense.locationOffer')}</h3>
    <p>{t('expense.locationPrivacy')}</p>
    <p>{t(enabled ? 'expense.locationEnabled' : 'expense.locationDisabled')}</p>
    <div className="toolbar">
      <button type="button" disabled={status === 'pending'} onClick={() => void enable()}>
        {t(enabled ? 'expense.locationRetry' : 'expense.locationEnable')}
      </button>
      <button type="button" onClick={() => {
        storeLocationPreference(identity, false); setEnabled(false); setStatus('idle')
      }}>{t(enabled ? 'expense.locationDisable' : 'expense.locationNotNow')}</button>
    </div>
    {!canLocate() && <p>{t('expense.locationStatus.unavailable')}</p>}
    <LocationStatusMessage status={status} />
  </section>
}

function LocationStatusMessage({ status }: { status: LocationStatus }) {
  const { t } = useTranslation()
  return status === 'idle' || status === 'ready' ? null : <p role="status">{t('expense.locationStatus.' + status)}</p>
}

type LocationControls = {
  location: ExpenseLocation | null
  status: LocationStatus
  manual: () => void
  place: (name: string) => void
  remove: () => void
}

export function ExpenseLocationFields({ controls, historical }: { controls: LocationControls; historical: boolean }) {
  const { t } = useTranslation()
  const current = controls.location
  return <details>
    <summary>{t('expense.location')}</summary>
    <div className="stack">
      <label>{t('expense.place')}<input maxLength={160} value={current?.place_label ?? ''} onChange={event => controls.place(event.target.value)} /></label>
      <p>{t(historical ? 'expense.locationHistorical' : 'expense.locationPrivacy')}</p>
      <div className="toolbar">
        <button type="button" disabled={controls.status === 'pending'} onClick={controls.manual}>
          <MapPin aria-hidden="true" />{t(current?.latitude !== undefined ? 'expense.locationRetry' : 'expense.locationAdd')}
        </button>
        {(current?.latitude !== undefined || current?.place_label) &&
          <button type="button" onClick={controls.remove}>{t('expense.locationRemove')}</button>}
      </div>
      <LocationStatusMessage status={controls.status} />
      {current?.latitude !== undefined && current.longitude !== undefined && <>
        {current.accuracy_m !== undefined && <p>{t('expense.locationAccuracy', { meters: current.accuracy_m })}</p>}
        <MapLink location={current} />
      </>}
    </div>
  </details>
}

export function MapLink({ location }: { location: ExpenseLocation }) {
  const { t } = useTranslation()
  if (location.latitude === undefined || location.longitude === undefined) return null
  // Build and open the external URL only from the user's deliberate action.
  return <div>
    <p>{t('expense.locationMapPrivacy')}</p>
    <button type="button" className="link" onClick={() => {
      const query = new URLSearchParams({ mlat: String(location.latitude), mlon: String(location.longitude) })
      window.open('https://www.openstreetmap.org/?' + query.toString(), '_blank', 'noopener,noreferrer')
    }}>{t('expense.locationMap')}</button>
  </div>
}
