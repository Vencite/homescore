import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import { i18n } from '../locales/language'
import { RoomIcon } from './RoomIcon'

test('RoomIcon renders the room name and supplied icon', () => {
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><RoomIcon icon="🛁" label="Lazienka" /></I18nextProvider>,
  )
  assert.match(html, /class="room-icon"/)
  assert.match(html, /aria-label="Pomieszczenie: Lazienka"/)
  assert.match(html, /title="Lazienka"/)
  assert.match(html, /🛁/)
})

test('RoomIcon uses the default icon without a label', () => {
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><RoomIcon icon="  " /></I18nextProvider>,
  )
  assert.match(html, /aria-label="Pomieszczenie"/)
  assert.doesNotMatch(html, /title=/)
  assert.match(html, /⌂/)
})

test('RoomIcon renders a registered Lucide icon', () => {
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><RoomIcon icon="sofa" label="Salon" /></I18nextProvider>,
  )
  assert.match(html, /lucide-sofa/)
})

test('Decorative room icons use the neutral fallback for unregistered values', () => {
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><RoomIcon icon="unknown user text" decorative /></I18nextProvider>,
  )
  assert.match(html, /aria-hidden="true"/)
  assert.match(html, /lucide-box/)
  assert.doesNotMatch(html, /aria-label=|unknown user text/)
})

test('unrecognized stored identifiers use a neutral fallback', () => {
  for (const icon of ['<svg onload=alert(1)>', 'mdi:<raw>', 'unrecognized-icon']) {
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}><RoomIcon icon={icon} /></I18nextProvider>,
    )
    assert.match(html, /lucide-box/)
    assert.doesNotMatch(html, /onload|unrecognized-icon/)
  }
})
