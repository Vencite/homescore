import react from '@vitejs/plugin-react'
import { mdiData } from './mdi-data'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    proxy: { '/api': `http://127.0.0.1:${process.env.HOMESCORE_PORT ?? '8080'}` },
  },
  plugins: [mdiData(), react()],
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
})
