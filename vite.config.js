import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { forms } from './src/content/forms.js'

// Emit real HTML entries so shared URLs work on Workers Assets and have their own link previews.
const formPages = {
  name: 'tags-form-pages',
  enforce: 'post',
  generateBundle(_, bundle) {
    const home = bundle['index.html'].source
    for (const { path, title } of Object.values(forms)) {
      this.emitFile({
        type: 'asset',
        fileName: path.slice(1) + '.html',
        source: home
          .replaceAll('TAGS | Telangana Association of Greater St. Louis', title + ' | TAGS St. Louis')
          .replaceAll('https://telanganastl.org/"', 'https://telanganastl.org' + path + '"'),
      })
    }
  },
}

const localApi = 'http://127.0.0.1:8787'

export default defineConfig({
  plugins: [react(), formPages],
  server: {
    proxy: {
      '/api': {
        target: localApi,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, request) => {
            // Forward only same-origin local UI submissions as same-origin Worker requests.
            const { host, origin } = request.headers
            if (origin === 'http://' + host && /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host))
              outgoing.setHeader('Origin', localApi)
          })
        },
      },
    },
  },
})
