/* خدمة العمل: كاش كامل + network-first للصفحة والكود + cache-first للصور والخطوط
   يعني التحديث بيوصل لوحده أول فتحة، والبرنامج بيفتح من غير نت. */
const VERSION = 'v1798366807449'
const CACHE = `prints-${VERSION}`
const BASE = self.registration.scope
const SHELL = [BASE, BASE + 'index.html', BASE + 'manifest.webmanifest', BASE + 'icons/icon-192.png', BASE + 'icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => null)))
    /* نجهّز كمان ملفات البناء الحالية (JS/CSS) عشان أول فتحة من غير نت تشتغل */
    try {
      const res = await fetch(BASE + 'index.html', { cache: 'reload' })
      if (res && res.ok) {
        const html = await res.text()
        const urls = Array.from(new Set((html.match(/\/assets\/[A-Za-z0-9._-]+\.(?:js|css)/g) || [])))
        await Promise.all(urls.map((u) => cache.add(new Request(new URL(u.replace(/^\//, ''), BASE).toString(), { cache: 'reload' })).catch(() => null)))
      }
    } catch (e) { /* تجاهل */ }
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

  /* الصفحة: من الشبكة أولاً، ولو مفيش نت من الكاش */
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const fresh = await fetch(req)
        if (fresh && fresh.ok) cache.put(BASE + 'index.html', fresh.clone())
        return fresh
      } catch {
        return (await cache.match(BASE + 'index.html')) || (await cache.match(BASE)) || Response.error()
      }
    })())
    return
  }

  /* الكود (JS/CSS): من الشبكة أولاً — عشان أي تحديث يوصل فورًا — والكاش احتياطي */
  if (/\.(js|css)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const fresh = await fetch(req, { cache: 'no-cache' })
        if (fresh && fresh.ok) cache.put(req, fresh.clone())
        return fresh
      } catch {
        return (await cache.match(req)) || Response.error()
      }
    })())
    return
  }

  /* صور وخطوط وباقي الملفات: من الكاش فورًا مع تحديث في الخلفية */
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
