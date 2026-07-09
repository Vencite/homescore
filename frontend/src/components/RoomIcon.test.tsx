import assert from 'node:assert/strict'
import test from 'node:test'
import { RoomIcon } from './RoomIcon'

test('RoomIcon renders provided icon and room label', () => {
  const element = RoomIcon({
    icon: '🛁',
    label: 'Lazienka',
  }) as unknown as {
    props: { className: string; 'aria-label': string; title: string; children: string }
  }

  assert.equal(element.props.className, 'room-icon')
  assert.equal(element.props['aria-label'], 'Pomieszczenie: Lazienka')
  assert.equal(element.props.title, 'Lazienka')
  assert.equal(element.props.children, '🛁')
})

test('RoomIcon falls back to default icon without label', () => {
  const element = RoomIcon({
    icon: '   ',
  }) as unknown as {
    props: { 'aria-label': string; title: undefined; children: string }
  }

  assert.equal(element.props['aria-label'], 'Pomieszczenie')
  assert.equal(element.props.title, undefined)
  assert.equal(element.props.children, '⌂')
})
