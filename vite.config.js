import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['.apps.run.brev.nvidia.com'],
    proxy: {
      // Proxy REST API calls to the FastAPI backend
      '/health': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/transcribe': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/transcribe-chunk': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/summarize': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/ask': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      // Proxy WebSocket streaming endpoint
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
