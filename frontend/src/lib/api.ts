export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const request: RequestInit = { method }
  if (body instanceof FormData) {
    request.body = body
  } else if (body !== undefined) {
    request.headers = { 'Content-Type': 'application/json' }
    request.body = JSON.stringify(body)
  }
  const response = await fetch('/api' + path, request)
  const value = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new ApiError(response.status, value?.message ?? 'Nie udało się wykonać operacji.')
  }
  if (value === undefined) throw new Error('Nieprawidłowa odpowiedź serwera.')
  return value as T
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}
