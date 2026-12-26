/* خدمة العمل دون اتصال — نظام مخزن المطبوعات */
const VERSION = 'v1798288797106'
const CACHE = `prints-${VERSION}`
const BASE = self.registration.scope
const SHELL = [BASE, BASE + 'index.html', BASE + 'manifest.webmanifest', BASE + 'icons/icon-192.png', BASE + 'icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => null)))
    self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.startsWith('prints-') && k !== CACHE).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // التنقل: من الشبكة أولاً ثم النسخة المحفوظة
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req)
        const cache = await caches.open(CACHE)
        cache.put(BASE + 'index.html', fresh.clone())
        return fresh
      } catch {
        const cache = await caches.open(CACHE)
        return (await cache.match(BASE + 'index.html')) || (await cache.match(BASE)) || Response.error()
      }
    })())
    return
  }

  // ملفات الكود (JS/CSS): من الشبكة أولاً — عشان أي تحديث يوصل فورًا من غير ما الجهاز يفضل على نسخة قديمة
  const isCode = /\.(js|css)$/.test(url.pathname)
  if (isCode) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-cache' })
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE)
          cache.put(req, fresh.clone())
        }
        return fresh
      } catch {
        const cache = await caches.open(CACHE)
        return (await cache.match(req)) || Response.error()
      }
    })())
    return
  }

  // باقي الملفات (صور/خطوط): من الكاش فوراً مع تحديث في الخلفية
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const hit = await cache.match(req)
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone())
      return res
    }).catch(() => null)
    return hit || (await network) || Response.error()
  })())
})
