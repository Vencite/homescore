import { formattingLocale } from '../locales/language'

export function parseDecimal(input: string): number {
  const value = input.trim().replace(',', '.')
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN
}

export function decimalInput(value: number): string {
  const separator = new Intl.NumberFormat(formattingLocale()).formatToParts(1.5).find(({ type }) => type === 'decimal')
  return String(value).replace('.', separator?.value ?? '.')
}
