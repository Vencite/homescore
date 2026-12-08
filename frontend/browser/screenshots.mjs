/* global localStorage */
// Captures every main view and settings page at phone and desktop widths with
// synthetic data, then writes one contact sheet per width for quick review.
// Run through ops/screenshots.sh, which builds and starts an isolated server.
import { chromium } from 'playwright'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { env } from 'node:process'

const baseURL = env.HOMESCORE_BROWSER_URL ?? 'http://127.0.0.1:15342'
const out = env.HOMESCORE_SCREENSHOTS ?? 'screenshots'
const locale = env.HOMESCORE_SCREENSHOT_LOCALE ?? 'pl'
const only = env.HOMESCORE_SCREENSHOT_ONLY ?? ''
const theme = env.HOMESCORE_SCREENSHOT_THEME ?? 'light'
const routes = ['/', '/zadania', '/tydzien', '/wydatki', '/statystyki', '/historia', '/przypomnienia',
  '/ustawienia', '/ustawienia/wyglad', '/ustawienia/jezyk', '/ustawienia/uzytkownicy', '/ustawienia/punktacja',
  '/ustawienia/bilans', '/ustawienia/bilans/punktacja', '/ustawienia/pomieszczenia', '/ustawienia/kategorie',
  '/ustawienia/api', '/ustawienia/poczta', '/ustawienia/kopie-zapasowe', '/ustawienia/aktualizacje',
  '/ustawienia/diagnostyka', '/ustawienia/zarzadzanie-katalogiem'].filter(route => !only || route.includes(only))
const widths = [['mobile', 390, 844], ['desktop', 1440, 900]]

mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
try {
  const seed = await browser.newContext({ baseURL })
  const account = { email: 'owner@example.test', password: 'fixture-password' }
  const setup = await seed.request.post('/api/setup', { data: { ...account, name: 'Ala Nowak', household: 'Synthetic home', locale } })
  if (!setup.ok() && !(await seed.request.post('/api/login', { data: account })).ok()) throw new Error(await setup.text())
  if (setup.ok()) {
    const session = await (await seed.request.get('/api/session')).json()
    const headers = { 'X-HomeScore-User': session.user.id }
    const member = await (await seed.request.post('/api/members', { headers, data: {
      name: 'Tomek', email: 'member@example.test', password: 'fixture-password' } })).json()
    for (const [name, points] of [['Vacuum the living room', 3], ['Dishes', 2], ['Laundry', 2], ['Clean windows', 5], ['Take out the rubbish', 1]]) {
      await seed.request.post('/api/tasks', { headers, data: { name, points, category: 'other' } })
      await seed.request.post('/api/completions', { headers, data: { name, points, idempotency_key: name } })
    }
    await seed.request.post('/api/reminders', { headers, data: { recipient: member.id, kind: 'text', text: 'Buy milk', idempotency_key: 'reminder' } })
    await seed.request.post('/api/expenses', { headers, data: { amount_minor: 4599, title: 'Groceries', idempotency_key: 'expense' } })
  }
  const storageState = await seed.storageState()
  for (const [name, width, height] of widths) {
    const context = await browser.newContext({ baseURL, storageState, viewport: { width, height }, isMobile: name === 'mobile', hasTouch: name === 'mobile', reducedMotion: 'reduce' })
    await context.addInitScript(value => localStorage.setItem('homescore:theme', value), theme)
    const page = await context.newPage()
    for (const route of routes) {
      await page.goto(route)
      await page.waitForLoadState('networkidle')
      await page.screenshot({ path: `${out}/${name}${route.replaceAll('/', '_') || '_'}.png`, fullPage: name === 'mobile' })
    }
    await context.close()
  }
  for (const [name] of widths) {
    const files = readdirSync(out).filter(file => file.startsWith(name + '_') && file.endsWith('.png')).sort()
    const columns = name === 'mobile' ? 6 : 3
    const html = `<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},1fr);gap:6px;background:#888;font:14px sans-serif">${
      files.map(file => `<figure style="margin:0;background:#fff"><figcaption>${file}</figcaption><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(out + '/' + file).toString('base64')}"></figure>`).join('')}</body>`
    const sheet = await browser.newPage({ viewport: { width: 2400, height: 800 } })
    await sheet.setContent(html)
    await sheet.screenshot({ path: `${out}/sheet-${name}.png`, fullPage: true })
    await sheet.close()
  }
} finally {
  await browser.close()
}
