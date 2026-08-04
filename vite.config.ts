import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { realpathSync } from 'node:fs'

export default defineConfig(() => ({
  // This workspace is exposed through a Windows mapped path. Vite must use
  // the canonical directory or dev mode can serve TSX as untransformed JS.
  root: realpathSync(process.cwd()),
  // Nothing is copied wholesale into the public artifact. Assets must be
  // imported deliberately so Vite can fingerprint and include only files
  // that the application actually uses.
  publicDir: false as const,
  // This repository is the user-level GitHub Pages site, so production is
  // served from https://keyanhu-git.github.io/ rather than a project subpath.
  base: '/',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    host: '127.0.0.1'
  },
  build: {
    target: 'esnext',
    // Keep authored TSX, shaders, and component structure out of the public
    // Pages artifact. Browser-delivered JavaScript remains inspectable by
    // nature, but it is shipped minified without reconstructable source maps.
    sourcemap: false
  }
}))
