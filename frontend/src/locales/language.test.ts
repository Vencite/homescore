import { decimalInput, parseDecimal } from '../lib/decimal'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { accountLanguage, guestLanguage, i18n } from './language'
import pl from './pl.json'
import en from './en.json'

type Catalog = Record<string, string>
const pluralSuffix = /_(one|two|few|many|zero|other)$/
const placeholders = (message: string) => [...message.matchAll(/{{\s*(\w+)(?:\s*,[^}]+)?\s*}}/g)].map((match) => match[1]).sort()

function validateCatalogs(catalogs: Record<string, Catalog>) {
  const keys = new Set(Object.values(catalogs).flatMap((catalog) =>
    Object.keys(catalog).map((key) => key.replace(pluralSuffix, '')),
  ))
  for (const key of keys) {
    const isPlural = Object.values(catalogs).some((catalog) => key + '_other' in catalog)
    let variables: string[] | undefined
    for (const [locale, catalog] of Object.entries(catalogs)) {
      const expected = isPlural
        ? new Intl.PluralRules(locale).resolvedOptions().pluralCategories.map((suffix) => key + '_' + suffix)
        : [key]
      for (const variant of expected) {
        const message = catalog[variant]
        assert.ok(message?.trim(), `Missing ${locale} message ${variant}`)
        variables ??= placeholders(message)
        assert.deepEqual(placeholders(message), variables, `Interpolation differs in ${locale} ${variant}`)
      }
    }
  }
}

test('catalogs contain the required keys, plural forms and placeholders', () => {
  validateCatalogs({ pl, en })
  const broken: Catalog = { ...en }
  delete broken['common.language']
  assert.throws(() => validateCatalogs({ pl, en: broken }), /Missing en message common.language/)
})

test('guest selection and account precedence are independent', () => {
  assert.equal(guestLanguage('pl', ['en-GB']), 'pl')
  assert.equal(guestLanguage(null, ['de-DE', 'en-GB']), 'en')
  assert.equal(guestLanguage('de', ['fr-CA']), 'pl')
  assert.equal(accountLanguage('en', 'pl'), 'en')
  assert.equal(accountLanguage(undefined, 'en'), 'en')
  assert.equal(accountLanguage('de', undefined), 'pl')
})

test('Polish plural forms and English interpolation', () => {
  for (const [count, noun] of [[1, 'wykonanie'], [2, 'wykonania'], [5, 'wykonań'], [12, 'wykonań'], [22, 'wykonania'], [1.5, 'wykonania']] as const) {
    assert.equal(i18n.getFixedT('pl')('weekly.completionCount', { count }), `${new Intl.NumberFormat('pl').format(count)} ${noun}`)
  }
  assert.equal(i18n.getFixedT('en')('weekly.completionCount', { count: 2 }), '2 completions')
  assert.equal(i18n.getFixedT('en')('dashboard.helloName', { name: '<Ada>' }), 'Hello, <Ada>.')
})

test('source references known messages and keeps JSX text in catalogs', () => {
  const keys = new Set(Object.keys(pl).map((key) => key.replace(pluralSuffix, '')))
  const literalText = new Set(['ZIP', 'HomeScore'])
  for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node) => {
      const location = () => `${path}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`
      if (ts.isCallExpression(node) && /^(?:t|translate|i18n\.t)$/.test(node.expression.getText(source))) {
        const first = node.arguments[0]
        if (first && ts.isStringLiteral(first)) {
          assert.ok(keys.has(first.text), `${location()} Unknown message ${first.text}`)
        }
      }
      if (ts.isJsxText(node)) {
        const value = node.getText(source).trim()
        assert.ok(!/\p{L}/u.test(value) || literalText.has(value), `${location()} Move JSX copy into the catalog: ${value}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
})

test('decimal inputs preserve numeric values in either locale', async () => {
  for (const [locale, text] of [['pl', '1,25'], ['en', '1.25']] as const) {
    await i18n.changeLanguage(locale)
    assert.equal(decimalInput(1.25), text)
    assert.equal(parseDecimal(text), 1.25)
  }
  await i18n.changeLanguage('pl')
  assert.ok(Number.isNaN(parseDecimal('1,2.3')))
  assert.ok(Number.isNaN(parseDecimal('0x12')))
})
