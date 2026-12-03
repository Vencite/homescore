import { createRequire } from 'node:module'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)

export function mdiData(): Plugin {
  return {
    name: 'homescore-mdi',
    enforce: 'pre',
    transform(source, id) {
      const paths = id.endsWith('/mdiPaths.ts')
      if (!paths && !id.endsWith('/mdiIndex.ts')) return
      const metadata = require('@mdi/svg/meta.json') as {
        name: string; deprecated: boolean; aliases: string[]; tags: string[]
      }[]
      const library = require('@mdi/js') as Record<string, string>
      const entries = metadata.flatMap(({ name, tags, aliases, deprecated }) => {
        if (deprecated || tags.some(tag => tag === 'Brand / Logo') || !/^[a-z0-9-]{1,60}$/.test(name)) return []
        const key = 'mdi' + name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('')
        const path = library[key]
        return typeof path === 'string' ? [[name, paths ? path : [...aliases, ...tags].join(' ')]] : []
      })
      return source.replace(paths ? '/* data */ __HOMESCORE_MDI_PATHS__' : '/* data */ __HOMESCORE_MDI_INDEX__', JSON.stringify(Object.fromEntries(entries)))
    },
  }
}
