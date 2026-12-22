import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Settings } from '../lib/types'

interface SettingsValue {
  settings: Settings | null
  loading: boolean
  reload: () => Promise<void>
}

const SettingsContext = createContext<SettingsValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const { data } = await supabase.from('settings').select('*').eq('id', 1).maybeSingle()
    const row = (data as Settings) || null
    // توحيد اسم الشركة في البيانات المحفوظة من نسخة أقدم
    if (row && row.company_name === 'جلاس بي فارما') {
      row.company_name = 'جلاسبي فارما'
      try { await supabase.from('settings').update({ company_name: 'جلاسبي فارما' }).eq('id', 1) } catch { /* ignore */ }
    }
    setSettings(row)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const saved = localStorage.getItem('prints_theme')
    if (saved === 'dark') document.documentElement.classList.add('dark')
  }, [load])

  const value = useMemo(() => ({ settings, loading, reload: load }), [settings, loading, load])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsValue {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings outside provider')
  return ctx
}
