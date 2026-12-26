/* مفتاح تنظيف (kill-switch): بيمسح كل الكاشات، بيلغي تسجيل نفسه، وبيعيد تحميل أي تاب مفتوح مرة واحدة.
   بعد كده مفيش service worker خالص — الصفحة بتيجي من الشبكة على طول، فأي تحديث بيوصل أول فتحة. */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    } catch (e) { /* تجاهل */ }
    try {
      const reg = self.registration
      await reg.unregister()
    } catch (e) { /* تجاهل */ }
    try {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      await Promise.all(clients.map((c) => c.navigate(c.url).catch(() => null)))
    } catch (e) { /* تجاهل */ }
  })())
})

/* مفيش fetch handler: كل الطلبات بتروح للشبكة مباشرة */
