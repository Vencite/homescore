import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import { i18n } from '../locales/language'
import { AvatarSelector } from './ui/AvatarSelector'
import { FilterLayout } from './ui/FilterLayout'
import { PeriodToolbar } from './ui/PeriodToolbar'
import { shouldDismissSheet } from './ui/sheetGesture'

test('visual styling uses the shared token layer', () => {
  const visual = /(?:^|[;{])\s*(?:color|background(?:-color)?|border(?:-radius|-color)?|box-shadow|font-size|font-weight|(?:row-|column-)?gap|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?)\s*:\s*([^;{}]+)/gm
  const literal = /#[0-9a-f]{3,8}\b|\b(?:white|black|rgba?|hsla?)\b|(?:^|[^%\w.])-?(?:\d*\.)?[1-9]\d*(?:px|rem)\b/i
  for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.css')) continue
    const path = join(entry.parentPath, entry.name)
    if (path === join('src', 'tokens.css')) continue
    const css = readFileSync(path, 'utf8').replace(/\/\*[^]*?\*\//g, '')
    for (const match of css.matchAll(visual)) {
      // One-pixel borders and percentage radii are structural.
      const value = match[1].replace(/\b1px\b/g, '')
      assert.doesNotMatch(value, literal, `${path}: use a shared token for ${match[0].trim()}`)
    }
    if (path !== join('src', 'index.css')) {
      assert.doesNotMatch(css, /\.(?:card|task-item|journal-row|settings-row|period-toolbar|page-head)\s*[{,]/)
    }
  }
})

test('period actions remain separate from the live range and filter content precedes its panel', () => {
  const markup = renderToStaticMarkup(<I18nextProvider i18n={i18n}><FilterLayout panel={<aside>Filters</aside>}>
    <PeriodToolbar range="2–8 June" previous={() => {}} next={() => {}} actions={<button>Goal</button>} />
  </FilterLayout></I18nextProvider>)
  assert.match(markup, /period-range[^]*aria-live="polite">2–8 June<[^]*page-actions[^]*>Goal<[^]*<aside>Filters/)
  assert.equal((markup.match(/aria-label=/g) ?? []).length, 2)
})

test('avatar selector shows the active choice with an initials fallback and omits inactive choices', () => {
  const member = (user: string, name: string, active: boolean) => ({
    id: user, household: 'home', user, role: 'member' as const, active,
    expand: { user: { id: user, name, email: '' } },
  })
  const markup = renderToStaticMarkup(<I18nextProvider i18n={i18n}><AvatarSelector
    members={[member('one', 'Ala Testowa', true), member('two', 'Ola Archiwalna', false)]}
    value="one" onChange={() => {}} label="Members" empty="Everyone" all /></I18nextProvider>)
  assert.match(markup, /aria-label="Members · Ala Testowa"/)
  assert.match(markup, /aria-pressed="true"[^]*>AT</)
  assert.doesNotMatch(markup, /Ola Archiwalna/)
})

test('both system palettes provide contrast for text, controls and chart series', () => {
  const css = readFileSync('src/tokens.css', 'utf8')
  const [light, dark] = css.split(':root[data-theme="dark"]')
  function values(block: string) {
    return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value]))
  }
  const lightTokens = values(light)
  const darkTokens = { ...lightTokens, ...values(dark) }
  for (const [scheme, tokens] of Object.entries({ light: lightTokens, dark: darkTokens })) {
    function luminance(role: string): number {
      const value = tokens[role]
      if (value.startsWith('var(--')) return luminance(value.slice(6, -1))
      const hex = value === 'white' ? '#ffffff' : value
      assert.match(hex, /^#[0-9a-f]{6}$/i)
      return [1, 3, 5].reduce((sum, offset, index) => {
        const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255
        return sum + [0.2126, 0.7152, 0.0722][index] *
          (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      }, 0)
    }
    function contrast(foreground: string, background: string, minimum: number) {
      const a = luminance(foreground) + 0.05
      const b = luminance(background) + 0.05
      const ratio = Math.max(a, b) / Math.min(a, b)
      assert.ok(ratio >= minimum, `${scheme}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1`)
    }
    for (const background of ['canvas', 'surface', 'surface-muted', 'row-alternate', 'interactive-hover', 'group-surface']) {
      for (const foreground of ['text', 'text-secondary', 'muted', 'primary', 'error', 'overdue', 'success'])
        contrast(foreground, background, 4.5)
      contrast('focus-ring', background, 3)
    }
    for (const background of ['surface', 'surface-muted']) contrast('control-border', background, 3)
    for (const background of ['selected', 'selected-hover', 'avatar-surface']) contrast('hover', background, 4.5)
    for (const background of ['accent-fill', 'accent-fill-hover']) contrast('on-accent', background, 4.5)
    for (const background of ['danger-fill', 'danger-fill-hover']) contrast('on-danger', background, 4.5)
    for (const background of ['toast-surface', 'toast-action', 'toast-action-hover']) contrast('toast-text', background, 4.5)
    for (let slot = 1; slot <= 6; slot++) contrast(`series-${slot}`, 'surface', 4.5)
  }
})

test('launcher assets have separate opaque normal, maskable and Apple variants', () => {
  const html = readFileSync('index.html', 'utf8')
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.match(html, /name="color-scheme" content="light dark"/)
  assert.match(html, /name="theme-color" content="#f8f7fa"/)
  assert.match(html, /homescore:theme/)
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/brand\/apple-touch-icon-v2.png"/)
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ['/', '/', '/'])
  assert.deepEqual(manifest.icons.map(({ purpose, sizes }: { purpose: string; sizes: string }) => [purpose, sizes]),
    [['any', '192x192'], ['any', '512x512'], ['maskable', '192x192'], ['maskable', '512x512']])
  for (const { src, sizes } of [...manifest.icons, { src: '/brand/apple-touch-icon-v2.png', sizes: '180x180' }]) {
    const png = readFileSync('public' + src)
    const size = Number(sizes.split('x')[0])
    assert.equal(png.subarray(12, 16).toString(), 'IHDR')
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [size, size, 2])
  }
})

test('sheet dismissal requires a proportional pull or a decisive downward flick', () => {
  assert.equal(shouldDismissSheet(119, 600, 0), false)
  assert.equal(shouldDismissSheet(120, 600, 0), true)
  assert.equal(shouldDismissSheet(60, 240, 0), true)
  assert.equal(shouldDismissSheet(24, 600, 0.6), true)
  assert.equal(shouldDismissSheet(23, 600, 1), false)
  assert.equal(shouldDismissSheet(40, 600, -1), false)
})

test('brand fill covers only the brand marks, not the sidebar controls', () => {
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /\.brand-lockup svg,\.sidebar-head > svg \{ fill: currentColor \}/)
  assert.doesNotMatch(css, /\.sidebar-head svg\b/, 'sidebar toggle icons must keep their stroke-only Lucide look')
  assert.match(css, /\.sidebar-toggle\b/)
})

test('creation sheets open full screen on phones while confirmations stay as sheets', () => {
  const sheets = ['features/reminders/Reminders.tsx', 'features/completions/CompletionSheet.tsx',
    'features/expenses/ExpenseSheet.tsx', 'views/TaskFormSheet.tsx', 'views/RefCreateSheet.tsx',
    'features/settings/SettingsTiles.tsx'].map(path => readFileSync('src/' + path, 'utf8'))
  for (const source of sheets) assert.match(source, /fullScreen/)
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /dialog\[data-sheet-fullscreen\] > \.sheet-body \{ flex: 1; align-content: start \}/)
})
