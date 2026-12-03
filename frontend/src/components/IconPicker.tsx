import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mdiIndex } from './mdiIndex'
import MdiIcon from './MdiIcon'

const suggestions: Record<string, string> = {
  home: 'dom mieszkanie', sofa: 'salon kanapa', bed: 'sypialnia łóżko', bathtub: 'łazienka wanna',
  kitchen: 'kuchnia', 'washing-machine': 'pralka pranie', broom: 'miotła sprzątanie',
  flower: 'kwiat ogród', car: 'samochód garaż', paw: 'zwierzęta łapa', bird: 'ptak',
  fridge: 'lodówka', toilet: 'toaleta', office: 'biuro', 'door-open': 'drzwi przedpokój',
}

const normalize = (text: string) => text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('-', ' ')
const entries = Object.entries(mdiIndex).map(([name, metadata]) =>
  [name, normalize([name, metadata, suggestions[name]].join(' '))] as const)
const pageSize = 24

export function IconOptions({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  const results = terms.length ? entries.filter(([, text]) => terms.every(term => text.includes(term))).map(([name]) => name)
    : Object.keys(suggestions).filter(name => Object.hasOwn(mdiIndex, name))
  const pages = Math.ceil(results.length / pageSize)
  return <>
    <label className="field">{t('icons.search')}
      <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0) }} />
    </label>
    {!results.length && <p role="status">{t('icons.empty')}</p>}
    <div className="mdi-results">
      {results.slice(page * pageSize, (page + 1) * pageSize).map(name =>
        <button type="button" key={name} title={name} aria-label={name} aria-pressed={value === 'mdi:' + name} disabled={disabled}
          onClick={() => onChange('mdi:' + name)}><MdiIcon name={name} /></button>)}
    </div>
    {pages > 1 && <div className="toolbar">
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('weekly.previous')}</button>
      <span role="status">{page + 1} / {pages}</span>
      <button type="button" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>{t('weekly.next')}</button>
    </div>}
  </>
}
