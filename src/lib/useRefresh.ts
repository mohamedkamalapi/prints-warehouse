import { useEffect, useState } from 'react'

/** رقم بيتغير لما المستخدم يدوس زر التحديث في الهيدر — يتضاف لمصفوفة اعتماديات التحميل */
export function useRefreshSignal() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const h = () => setN((v) => v + 1)
    window.addEventListener('app:refresh', h)
    return () => window.removeEventListener('app:refresh', h)
  }, [])
  return n
}
