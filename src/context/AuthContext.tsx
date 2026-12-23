import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Action, Permission, Profile, Screen } from '../lib/types'
import { rolePreset } from '../lib/permissions'
import { prefetchAll } from '../lib/prefetch'

interface AuthValue {
  session: Session | null
  profile: Profile | null
  perms: Permission[]
  loading: boolean
  can: (screen: Screen, action?: Action) => boolean
  signIn: (identifier: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  reload: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)
const REV_KEY = 'prints_rev'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [perms, setPerms] = useState<Permission[]>([])
  const [loading, setLoading] = useState(true)
  const mounted = useRef(true)

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); setPerms([]); return }
    const { data: p } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    if (!p) { setProfile(null); setPerms([]); return }
    const stored = localStorage.getItem(REV_KEY)
    const revoked = (p as Profile).sessions_revoked_at || ''
    if (revoked && stored && stored !== revoked) {
      await supabase.auth.signOut()
      setProfile(null); setPerms([])
      return
    }
    if (revoked && !stored) localStorage.setItem(REV_KEY, revoked)
    setProfile(p as Profile)
    const { data: perm } = await supabase.from('user_permissions').select('*').eq('user_id', uid)
    setPerms((perm as Permission[]) || [])
    // نحمّل بيانات المخزن في الخلفية مرة واحدة، فالتنقّل بعد كده بيبقى فوري
    prefetchAll().catch(() => null)
  }, [])

  useEffect(() => {
    mounted.current = true
    supabase.auth.getSession().then(async ({ data }: any) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      if (mounted.current) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_evt: string, s: any) => {
      setSession(s)
      loadProfile(s?.user.id)
    })
    return () => { mounted.current = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  const signIn = useCallback(async (identifier: string, password: string) => {
    const id = identifier.trim()
    const { data: email, error: rpcErr } = await supabase.rpc('login_email', { p_identifier: id })
    if (rpcErr) throw new Error('تعذر الاتصال بالخادم، تأكد من الإنترنت وحاول مرة أخرى')
    if (!email) throw new Error('اسم المستخدم غير موجود أو الحساب موقوف')
    const { data, error } = await supabase.auth.signInWithPassword({ email: email as string, password })
    if (error) {
      if (/invalid login/i.test(error.message)) throw new Error('كلمة المرور غير صحيحة')
      if (/email not confirmed/i.test(error.message)) throw new Error('الحساب غير مُفعّل، تواصل مع المدير')
      throw new Error('تعذر تسجيل الدخول، حاول مرة أخرى')
    }
    const { data: p } = await supabase.from('profiles').select('*').eq('id', data.user.id).maybeSingle()
    if (p) localStorage.setItem(REV_KEY, (p as Profile).sessions_revoked_at || '')
    await loadProfile(data.user.id)
  }, [loadProfile])

  const signOut = useCallback(async () => {
    localStorage.removeItem(REV_KEY)
    await supabase.auth.signOut()
    setProfile(null); setPerms([])
  }, [])

  const can = useCallback((screen: Screen, action: Action = 'view') => {
    if (!profile || !profile.is_active) return false
    if (profile.role === 'admin') return true
    const row = perms.find((p) => p.screen === screen)
    if (!row) return rolePreset(profile.role)[screen]?.[action] ?? false
    switch (action) {
      case 'view': return row.can_view
      case 'add': return row.can_add
      case 'edit': return row.can_edit
      case 'cancel': return row.can_cancel
      case 'export': return row.can_export
      default: return false
    }
  }, [profile, perms])

  const value = useMemo<AuthValue>(() => ({
    session, profile, perms, loading, can, signIn, signOut,
    reload: () => loadProfile(session?.user.id),
  }), [session, profile, perms, loading, can, signIn, signOut, loadProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside provider')
  return ctx
}
