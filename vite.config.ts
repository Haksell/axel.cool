import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'

const pages = {
  main: resolve(import.meta.dirname, 'index.html'),
  zetamac: resolve(import.meta.dirname, 'zetamac/index.html'),
  queens: resolve(import.meta.dirname, 'queens/index.html'),
  tango: resolve(import.meta.dirname, 'tango/index.html'),
  kfs: resolve(import.meta.dirname, 'kfs/index.html'),
  skelet17: resolve(import.meta.dirname, 'skelet17/index.html'),
}

// Like GitHub Pages: redirect /zetamac to /zetamac/ (the dev server would not serve the page otherwise).
const trailingSlash = (): Plugin => {
  const dirs = Object.keys(pages)
    .filter((name) => name !== 'main')
    .map((name) => `/${name}`)
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const { pathname, search } = new URL(req.url ?? '/', 'http://localhost')
    if (dirs.includes(pathname)) {
      res.statusCode = 301
      res.setHeader('Location', `${pathname}/${search}`)
      res.end()
      return
    }
    next()
  }
  return {
    name: 'trailing-slash',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Multi-page app: unknown URLs 404 instead of falling back to the homepage.
  appType: 'mpa',
  plugins: [react(), tailwindcss(), trailingSlash()],
  build: {
    rolldownOptions: { input: pages },
  },
})
