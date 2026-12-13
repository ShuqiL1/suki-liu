import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Exposes `virtual:asset-sizes` — a map of every file under public/assets to its
 * byte size. The preloader uses it so the loading percentage is driven by real
 * bytes received, even when the server omits Content-Length (gzip, HTTP/2).
 */
function assetSizes(): Plugin {
  const id = 'virtual:asset-sizes'
  const resolved = '\0' + id
  const root = join(dirname(fileURLToPath(import.meta.url)), 'public')
  const walk = (dir: string, out: Record<string, number>) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      const st = statSync(full)
      if (st.isDirectory()) walk(full, out)
      else out[relative(root, full).split('\\').join('/')] = st.size
    }
    return out
  }
  return {
    name: 'asset-sizes',
    resolveId: (source) => (source === id ? resolved : null),
    load: (source) => (source === resolved ? `export default ${JSON.stringify(walk(join(root, 'assets'), {}))}` : null),
  }
}

// Production Pages builds set VITE_BASE=/suki-liu/. The relative default keeps ordinary
// local builds portable and is also useful for standalone review bundles.
export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: [react(), assetSizes()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules/three/')) return 'three'
          if (id.includes('node_modules/@react-three') || id.includes('node_modules/postprocessing') || id.includes('node_modules/n8ao')) return 'r3f'
          return undefined
        },
      },
    },
  },
  server: { host: true, port: 5173 },
})
