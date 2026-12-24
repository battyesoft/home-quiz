import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // Proxy API and WebSocket requests to the local Cloudflare Worker
    // (started with `wrangler dev --local` on port 8787).
    proxy: {
      '/api': 'http://localhost:8787',
      '/games': { target: 'http://localhost:8787', ws: true },
    },
  },
})
