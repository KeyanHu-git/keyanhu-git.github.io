import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/personal-website/' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    host: '127.0.0.1'
  },
  build: {
    target: 'esnext',
    sourcemap: true
  }
}))
