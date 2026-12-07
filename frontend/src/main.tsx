import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { I18nextProvider } from 'react-i18next'
import { guestLanguage, guestLanguageKey, i18n } from './locales/language'
import App from './App'
import { watchTheme } from './features/appearance/theme'
import { PasswordReset } from './features/auth/PasswordReset'

const initialLanguage = guestLanguage(localStorage.getItem(guestLanguageKey), navigator.languages)
document.documentElement.lang = initialLanguage
void i18n.changeLanguage(initialLanguage)
i18n.on('languageChanged', (locale) => { document.documentElement.lang = locale })

watchTheme()

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>{location.pathname === '/password-reset' ? <PasswordReset /> : <App />}</I18nextProvider>
    </QueryClientProvider>
  </StrictMode>,
)
