import fs from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// يبصم نسخة الكاش في service worker عند كل نشر
function swVersion() {
  return {
    name: 'sw-version',
    closeBundle() {
      try {
        const src = fs.readFileSync('public/sw.js', 'utf8').replace('__SW_VERSION__', 'v' + Date.now())
        fs.writeFileSync('dist/sw.js', src)
      } catch { /* ignore */ }
    },
  }
}

export default defineConfig({
  plugins: [react(), swVersion()],
  base: process.env.VITE_BASE || '/prints-warehouse/',
})
