import { createInstance } from 'i18next'
import pl from './pl.json'
import en from './en.json'

export const languages = {
  pl: { label: 'Polski', format: 'pl-PL' },
  en: { label: 'English', format: 'en-GB' },
} as const

export type Language = keyof typeof languages
export const fallbackLanguage = 'pl' satisfies Language
export const guestLanguageKey = 'homescore-language'

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(languages, value)
}

export function guestLanguage(choice: unknown, browser: readonly string[]): Language {
  if (isLanguage(choice)) return choice
  for (const tag of browser) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return fallbackLanguage
}

export function accountLanguage(override: unknown, household: unknown): Language {
  if (isLanguage(override)) return override
  return isLanguage(household) ? household : fallbackLanguage
}

export function formattingLocale() {
  return languages[accountLanguage(i18n.language, undefined)].format
}

export const i18n = createInstance()
void i18n.init({
  lng: fallbackLanguage,
  fallbackLng: fallbackLanguage,
  resources: { en: { translation: en }, pl: { translation: pl } },
  initAsync: false,
  interpolation: { escapeValue: false },
})

export type MessageKey = keyof typeof pl
export function translate(key: MessageKey, values?: Record<string, unknown>) {
  return values ? i18n.t(key, values) : i18n.t(key)
}
