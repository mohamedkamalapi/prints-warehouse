// كاش بسيط في الذاكرة للبيانات المرجعية — يمنع إعادة تحميل نفس الحاجة مع كل تنقّل
type Entry = { at: number; value: unknown }
const store = new Map<string, Entry>()

export async function cached<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
  const hit = store.get(key)
  const now = Date.now()
  if (hit && now - hit.at < ttlMs) return hit.value as T
  const value = await fetcher()
  store.set(key, { at: now, value })
  return value
}

export function clearCache(prefix?: string) {
  if (!prefix) { store.clear(); return }
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k)
}
