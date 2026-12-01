import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const port = env.INDEXER_DEV_PROXY_PORT
  const proxyEnabled = env.VITE_INDEXER_ENABLED === 'true' && Boolean(port)
  if (proxyEnabled && (!/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    throw new Error('INDEXER_DEV_PROXY_PORT must be a valid localhost port')
  }
  return {
  plugins: [react(), tailwindcss(), {
    name: 'local-indexer-only',
    configureServer(server) {
      if (!proxyEnabled) return
      server.middlewares.use('/__indexer', (req, res, next) => {
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')) {
          res.statusCode = 403
          res.end()
          return
        }
        next()
      })
    },
  }],
  server: proxyEnabled ? {
    host: '127.0.0.1',
    proxy: {
      '/__indexer': {
        target: `http://127.0.0.1:${port}`,
        rewrite: path => path.replace(/^\/__indexer/, ''),
      },
    },
  } : undefined,
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('@stellar/stellar-sdk')) return 'stellar-sdk'
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'react-vendor'
          return undefined
        },
      },
    },
  },
  }
})
