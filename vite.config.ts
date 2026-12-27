import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  base: './',
  plugins: [
    react(),
    {
      name: 'offline-policy',
      // The dev server needs a websocket. The built site never initiates connections.
      transformIndexHtml(html) {
        if (command !== 'build') return html
        const policy =
          "default-src 'self'; connect-src 'none'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"
        return html.replace(
          '<title>',
          `<meta http-equiv="Content-Security-Policy" content="${policy}">\n    <title>`,
        )
      },
    },
  ],
}))
