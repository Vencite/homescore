/* global document, navigator, localStorage, window, history */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { env } from 'node:process'
import { chromium } from 'playwright'

const baseURL = env.HOMESCORE_BROWSER_URL ?? 'http://127.0.0.1:15340'
const account = { email: 'browser@example.test', password: 'fixture-password' }

test('mobile forms and cross-device preferences', { timeout: 120000 }, async () => {
  const browser = await chromium.launch()
  try {
    const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    for (const context of [phone, desktop]) context.setDefaultTimeout(7500)
    const setup = await phone.request.post('/api/setup', { data: { ...account, name: 'Owner', household: 'Browser fixture', locale: 'en' } })
    assert(setup.ok(), await setup.text())
    assert((await desktop.request.post('/api/login', { data: account })).ok())
    const session = await (await phone.request.get('/api/session')).json()
    const headers = { 'X-HomeScore-User': session.user.id }
    const task = await phone.request.post('/api/tasks', { headers, data: { name: 'Fixture task', points: 2, category: 'other' } })
    assert(task.ok(), await task.text())

    const page = await phone.newPage()
    await page.goto('/')
    const menu = page.getByRole('button', { name: 'Menu', exact: true })
    await menu.tap()
    const navigation = page.getByRole('navigation', { name: 'Main navigation' })
    await navigation.waitFor()
    assert.equal(await navigation.getByRole('link').count(), 7)
    // The phone drawer always shows labels, whatever the label setting for the layout.
    assert.equal(await navigation.locator('a span:visible').count(), 7)
    assert.equal(await navigation.locator('[aria-current=page]').getAttribute('href'), '/')
    await page.keyboard.press('Escape')
    await navigation.waitFor({ state: 'hidden' })
    assert(await menu.evaluate(node => node === document.activeElement))
    const fab = page.locator('.page-actions .quick-launch-fab')
    if (await fab.count()) {
      await fab.tap()
      const quick = page.locator('.anchored-popover:popover-open')
      await quick.waitFor()
      const actions = await quick.getByRole('button').count()
      assert(actions >= 2, `floating button offered ${actions} actions`)
      await page.keyboard.press('Escape')
      await quick.waitFor({ state: 'hidden' })
    }
    await page.locator('.search-launch').tap()
    const dialog = page.locator('dialog[open]')
    const search = dialog.locator('input[type=search]')
    await search.fill('Fixture')
    await search.evaluate(node => node.setSelectionRange(2, 4))
    const input = await search.elementHandle()
    await page.route('**/api/completions', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 500, json: {} }) : route.continue())
    const failed = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/completions'))
    await dialog.locator('.task-row').getByRole('button').tap()
    await failed
    assert(await input.evaluate(node => node === document.activeElement && node.selectionStart === 2 && node.selectionEnd === 4))
    const fullscreen = await page.locator('dialog[open]').evaluate(node => {
      const box = node.getBoundingClientRect()
      return { fullscreen: node.hasAttribute('data-sheet-fullscreen'), top: Math.round(box.top), height: Math.round(box.height) }
    })
    assert.equal(fullscreen.fullscreen, true)
    assert.deepEqual([fullscreen.top, fullscreen.height], [0, 844])
    await dialog.locator('.search-field input').fill('Fixture')
    await page.waitForTimeout(300)
    const visibleRows = await dialog.evaluate(node => {
      const list = node.querySelector('ul')
      if (!list) return 0
      const box = node.getBoundingClientRect()
      return [...list.querySelectorAll('.task-row')].filter(row => {
        const rowBox = row.getBoundingClientRect()
        return rowBox.top >= box.top && rowBox.bottom <= box.bottom
      }).length
    })
    assert(visibleRows > 0)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await dialog.waitFor({ state: 'hidden' })

    await page.goto('/')
    const desktopPage = await desktop.newPage()
    await desktopPage.goto('/ustawienia/wyglad')
    const labels = desktopPage.getByRole('checkbox', { name: 'Show icon labels' })
    await labels.uncheck()
    const savedPreferences = desktopPage.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/api/profile/ui-preferences'))
    await desktopPage.getByRole('button', { name: 'Save changes', exact: true }).click()
    assert((await savedPreferences).ok())
    const secondDesktop = await browser.newContext({ baseURL, storageState: await desktop.storageState() })
    const freshPage = await secondDesktop.newPage()
    await freshPage.goto('/ustawienia/wyglad')
    await freshPage.getByRole('checkbox', { name: 'Show icon labels' }).waitFor()
    assert.equal(await freshPage.getByRole('checkbox', { name: 'Show icon labels' }).isChecked(), false)

    await page.addInitScript(actor => {
      Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: 'prompt' }) } })
      Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: () => { window.locationCalls++ } } })
      window.locationCalls = 0
      localStorage.setItem('homescore:expense-location:' + JSON.stringify(['home', actor]), 'on')
    }, session.user.id)
    await page.reload()
    await menu.click()
    await navigation.getByRole('link', { name: 'Expenses' }).click()
    await navigation.waitFor({ state: 'hidden' })
    await page.waitForURL('**/wydatki')
    assert.equal(await page.getByRole('button', { name: 'Add expense', exact: true }).count(), 1)
    await page.getByRole('button', { name: 'Add expense', exact: true }).click()
    const amount = dialog.locator('input[inputmode=decimal]').first()
    await amount.fill('24.50')
    assert.equal(await page.evaluate(() => window.locationCalls), 0)
    const confirmation = page.waitForEvent('dialog')
    await page.evaluate(() => { history.back() })
    await (await confirmation).dismiss()
    await page.waitForURL('**/wydatki')
    assert.equal(await amount.inputValue(), '24.50')
    assert(await amount.evaluate(node => document.activeElement === node))
    const save = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/expenses'))
    await dialog.locator('footer button[type=submit].primary-button').click()
    const result = await save
    assert(result.ok(), await result.text())
    assert.equal((await result.json()).amount_minor, 2450)
    await dialog.waitFor({ state: 'hidden' })

    await page.goBack()
    await page.waitForURL(baseURL + '/')
    await page.goForward()
    await page.waitForURL('**/wydatki')

    await page.locator('.journal-row .popover-anchor > button').first().click()
    await page.getByRole('button', { name: 'Details', exact: true }).click()
    const detail = page.locator('dialog[open]')
    await detail.waitFor()
    const cdp = await phone.newCDPSession(page)
    await page.waitForTimeout(400)
    const handle = await detail.locator('.sheet-header').boundingBox()
    const x = Math.round(handle.x + 35)
    const y = Math.round(handle.y + 14)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (const distance of [12, 35, 65, 100, 145]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance }] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await detail.waitFor({ state: 'hidden' })

    const member = await phone.request.post('/api/members', { headers, data: {
      name: 'Member with a longer display name', email: 'member@example.test', password: 'fixture-password',
    } })
    assert(member.ok(), await member.text())
    const { id: recipient } = await member.json()
    const reminder = await phone.request.post('/api/reminders', { headers, data: {
      recipient, kind: 'text', text: 'Fixture reminder with a long title so that the row wraps on a phone',
      idempotency_key: 'browser-reminder',
    } })
    assert(reminder.ok(), await reminder.text())
    const completion = await phone.request.post('/api/completions', { headers, data: {
      name: 'Fixture completion with a longer title', points: 2, idempotency_key: 'browser-completion',
    } })
    assert(completion.ok(), await completion.text())
    const guest = await browser.newPage({ baseURL, locale: 'pl-PL', viewport: { width: 320, height: 740 } })
    await guest.goto('/')
    await guest.getByRole('heading', { name: 'Zaloguj się' }).waitFor()
    assert(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    await guest.close()

    for (const [locale, title, navigationName, period, location] of [
      ['en', 'Expenses', 'Main navigation', 'Expense month', 'Location'],
      ['pl', 'Wydatki', 'Główna nawigacja', 'Miesiąc wydatków', 'Lokalizacja'],
    ]) {
      assert((await phone.request.put('/api/profile/locale', { headers, data: { locale } })).ok())
      await page.goto('/ustawienia')
      await page.locator('.settings-links a').first().waitFor()
      const settings = await page.locator('.settings-links a').evaluateAll(links => links.map(link => link.pathname))
      const routes = new Set(['/', '/zadania', '/tydzien', '/statystyki', '/historia', '/przypomnienia', '/ustawienia',
        '/ustawienia/bilans/punktacja', ...settings])
      for (const [view, width] of [[page, 320], [desktopPage, 1440]]) {
        await view.setViewportSize({ width, height: 900 })
        for (const path of routes) {
          await view.goto(path)
          const main = view.getByRole('main')
          await main.getByRole('heading', { level: 1 }).waitFor().catch(error => {
            throw new Error(`${locale} ${width}px ${path}: ${view.url()}`, { cause: error })
          })
          await view.waitForLoadState('networkidle')
          if (path === '/przypomnienia') {
            await view.getByRole('button', { name: locale === 'pl' ? 'Wysłane' : 'Sent', exact: true }).click()
            await view.getByText('Fixture reminder with a long title so that the row wraps on a phone').waitFor()
            if (width === 320) {
              const row = view.locator('.reminder-list .journal-row')
              assert.equal(await row.getByRole('button').count(), 1)
              const trigger = row.getByRole('button')
              await trigger.click()
              await row.getByRole('button', { name: locale === 'pl' ? 'Edytuj' : 'Edit', exact: true }).click()
              const editor = view.locator('.reminder-list .inline-task-editor')
              await editor.waitFor()
              await editor.getByRole('button', { name: locale === 'pl' ? 'Anuluj' : 'Cancel', exact: true }).click()
              await editor.waitFor({ state: 'hidden' })
            }
          }
          if (path === '/statystyki' && width === 320) {
            await view.getByRole('button', { name: locale === 'pl' ? 'Opcje statystyk' : 'Statistics options' }).click()
            const compare = view.getByRole('button', { name: locale === 'pl'
              ? 'Porównaj z poprzednim okresem' : 'Compare with the previous period' })
            await compare.click()
            await compare.waitFor({ state: 'hidden' })
          }
          const layout = await main.evaluate(node => {
            const overlap = [...node.querySelectorAll('.toolbar, .page-actions, .period-range, .segments, .journal-row')].find(row => {
              const bounds = [...row.children].map(element => element.getBoundingClientRect())
                .filter(box => box.width && box.height)
              return bounds.some((box, index) => bounds.slice(index + 1).some(other =>
                Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 &&
                Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1))
            })
            return {
              viewport: document.documentElement.clientWidth,
              document: document.documentElement.scrollWidth,
              fixedActions: [...node.querySelectorAll('button')].filter(button => window.getComputedStyle(button).position === 'fixed' && !button.closest('.quick-launch-fab')).length,
              fab: Boolean(node.querySelector('.page-actions .quick-launch-fab')),
              fabFixed: (() => {
                const button = node.querySelector('.page-actions .quick-launch-fab')
                return Boolean(button && window.getComputedStyle(button).position === 'fixed')
              })(),
              overlap: overlap?.className,
            }
          })
          // The floating launcher is present and fixed on every page and width.
          assert(layout.fab && layout.fabFixed, `${locale} ${width}px ${path}: ${JSON.stringify(layout)}`)
          assert(layout.document <= layout.viewport && !layout.fixedActions && !layout.overlap,
            `${locale} ${width}px ${path}: ${JSON.stringify(layout)}`)
        }
      }
      for (const [view, width, height] of [
        [page, 320, 740], [page, 390, 844], [page, 667, 375],
        [desktopPage, 768, 900], [desktopPage, 1024, 900], [desktopPage, 1440, 900],
      ]) {
        await view.setViewportSize({ width, height })
        await view.goto('/wydatki')
        await view.getByRole('heading', { name: title, exact: true }).waitFor()
        const month = view.getByLabel(period, { exact: true })
        await month.waitFor()
        const controls = await view.locator('.period-range > *, .period-search, .period-toolbar .page-actions > *').evaluateAll(nodes =>
          nodes.map(node => {
            const { left, right, top, bottom } = node.getBoundingClientRect()
            return { left, right, top, bottom }
          }))
        assert(await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        const [arrow, picker, next] = controls
        assert(arrow.right <= picker.left && picker.right <= next.left)
        // Period, search, filter and overflow share one toolbar without overlapping.
        assert(controls.every((box, index) => controls.slice(index + 1).every(other =>
          Math.min(box.right, other.right) - Math.max(box.left, other.left) <= 1 ||
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) <= 1)), JSON.stringify(controls))
        assert.equal(controls.length, 6)
        const nav = view.getByRole('navigation', { name: navigationName })
        if (width < 768) await view.getByRole('button', { name: 'Menu', exact: true }).click()
        await nav.waitFor()
        assert.equal(await nav.getByRole('link').count(), 7)
        assert.equal(await nav.locator('[aria-current=page]').getAttribute('href'), '/wydatki')
        if (width >= 768) continue
        await view.keyboard.press('Escape')
        await nav.waitFor({ state: 'hidden' })
        if (width !== 320) continue
        const add = locale === 'pl' ? 'Dodaj wydatek' : 'Add expense'
        await view.getByRole('button', { name: add, exact: true }).click()
        const sheet = view.locator('dialog[open]')
        await sheet.locator('details > summary').first().click()
        const summary = sheet.getByText(location, { exact: true })
        await summary.click()
        const section = summary.locator('..')
        assert.equal(await section.locator('p, [title]').count(), 0)
      }
    }
  } finally {
    await browser.close()
  }
})
