/* global document, navigator, localStorage, window, history */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { env } from 'node:process'
import { chromium } from 'playwright'

const baseURL = env.HOMESCORE_BROWSER_URL ?? 'http://127.0.0.1:15340'
const account = { email: 'browser@example.test', password: 'fixture-password' }

test('mobile forms and cross-device preferences', { timeout: 60000 }, async () => {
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
    assert.equal(await navigation.locator('[aria-current=page]').getAttribute('href'), '/')
    await page.keyboard.press('Escape')
    await navigation.waitFor({ state: 'hidden' })
    assert(await menu.evaluate(node => node === document.activeElement))
    await page.locator('.quick-launch').tap()
    await page.getByRole('button', { name: 'Log completion', exact: true }).tap()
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
    const cdp = await phone.newCDPSession(page)
    await dialog.locator('.sheet-header').waitFor({ state: 'visible' })
    const header = await dialog.locator('.sheet-header').boundingBox()
    const x = Math.round(header.x + 35)
    const y = Math.round(header.y + 14)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (const distance of [12, 35, 65, 100, 145]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance }] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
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
    assert.equal(await page.locator('.quick-launch-fab').count(), 0)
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
    await dialog.locator('footer button[type=submit]').click()
    const result = await save
    assert(result.ok(), await result.text())
    assert.equal((await result.json()).amount_minor, 2450)
    await dialog.waitFor({ state: 'hidden' })

    await page.goBack()
    await page.waitForURL(baseURL + '/')
    await page.goForward()
    await page.waitForURL('**/wydatki')

    for (const [locale, title, navigationName, period, location] of [
      ['en', 'Expenses', 'Main navigation', 'Expense month', 'Location'],
      ['pl', 'Wydatki', 'Główna nawigacja', 'Miesiąc wydatków', 'Lokalizacja'],
    ]) {
      assert((await phone.request.put('/api/profile/locale', { headers, data: { locale } })).ok())
      for (const [view, width, height] of [
        [page, 320, 740], [page, 390, 844], [page, 667, 375],
        [desktopPage, 768, 900], [desktopPage, 1024, 900], [desktopPage, 1440, 900],
      ]) {
        await view.setViewportSize({ width, height })
        await view.goto('/wydatki')
        await view.getByRole('heading', { name: title, exact: true }).waitFor()
        const month = view.getByLabel(period, { exact: true })
        await month.waitFor()
        const controls = await view.locator('.period-range > *, .expense-search > *').evaluateAll(nodes =>
          nodes.map(node => {
            const { left, right, top, bottom } = node.getBoundingClientRect()
            return { left, right, top, bottom }
          }))
        assert(await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        const [arrow, picker, next, searchBox, filter, actions] = controls
        assert(arrow.right <= picker.left && picker.right <= next.left)
        assert(searchBox.right <= filter.left && filter.right <= actions.left && searchBox.top < actions.bottom)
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
