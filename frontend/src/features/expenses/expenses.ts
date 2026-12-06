import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { ExpenseLocation } from './location'
import { formattingLocale } from '../../locales/language'

export type Identity = { household: string; actor: string }
export type Member = { id: string; name: string; active: boolean }
export type Category = { id: string; name: string; active: boolean }
export type Currency = {
  currency: string; exponent: number; locked: boolean; supported: Record<string, number>; today: string; members: Member[]
}
export type Allocation = { member_id: string; amount_minor: number }
export type Expense = {
  id: string; title: string; amount_minor: number; currency: string; date: string; payer_id: string
  category_id: string; note: string; allocations: Allocation[]; revision: number; location?: ExpenseLocation | null
}
export type Summary = {
  total_minor: number; previous_total_minor: number | null; previous_month: string
  members: { member_id: string; paid_minor: number; allocated_minor: number }[]
  categories: { category_id: string; amount_minor: number }[]
}
export type ExpenseInput = {
  amount_minor: number; currency: string; date: string; payer_id: string; title: string; category_id: string; note: string
  allocations?: Allocation[]; equal_members?: string[]; location?: ExpenseLocation | null
}
export const expenseKeys = ({ household, actor }: Identity) => ['expenses', household, actor] as const

export function useExpenseCurrency(identity: Identity) {
  return useQuery({ queryKey: [...expenseKeys(identity), 'currency'], queryFn: () => api<Currency>('/expenses/currency', 'GET', undefined, identity.actor) })
}

export function useExpenseOptions(identity: Identity) {
  const key = expenseKeys(identity)
  const currency = useExpenseCurrency(identity)
  const categories = useQuery({ queryKey: [...key, 'categories'], queryFn: () => api<Category[]>('/expense-categories', 'GET', undefined, identity.actor) })
  return { currency, categories }
}

export function refreshExpenses(cache: QueryClient, identity: Identity) {
  void cache.invalidateQueries({ queryKey: expenseKeys(identity) })
}

export function parseMinor(input: string, exponent: number) {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(input.trim())
  if (!match || (match[2]?.length ?? 0) > exponent) return null
  const digits = match[1] + (match[2] ?? '').padEnd(exponent, '0')
  const amount = Number(digits)
  return Number.isSafeInteger(amount) && amount <= 1_000_000_000_000 ? amount : null
}

export function minorDecimal(amount: number, exponent: number) {
  const digits = String(amount).padStart(exponent + 1, '0')
  return exponent ? digits.slice(0, -exponent) + '.' + digits.slice(-exponent) : digits
}

export function formatMoney(amount: number, currency: Pick<Currency, 'currency' | 'exponent'>) {
  const [whole, fraction] = minorDecimal(amount, currency.exponent).split('.')
  const formatter = new Intl.NumberFormat(formattingLocale(), {
    style: 'currency', currency: currency.currency,
    minimumFractionDigits: currency.exponent, maximumFractionDigits: currency.exponent,
  })
  const decimals = new Intl.NumberFormat(formattingLocale(), {
    useGrouping: false, minimumIntegerDigits: currency.exponent || 1,
  })
  return formatter.formatToParts(BigInt(whole)).map(part =>
    part.type === 'fraction' ? decimals.format(BigInt(fraction)) : part.value,
  ).join('')
}

export function equalShares(amount: number, members: string[]): Allocation[] {
  if (!members.length) return []
  const total = BigInt(amount)
  const count = BigInt(members.length)
  return [...members].sort().map((member_id, index) => ({
    member_id, amount_minor: Number(total / count + (BigInt(index) < total % count ? 1n : 0n)),
  })).filter(item => item.amount_minor > 0)
}
