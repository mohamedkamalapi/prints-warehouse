import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Package, ArrowDownToLine, ArrowUpFromLine, RotateCcw,
  Truck, FileBarChart, Settings as SettingsIcon, Users, LogOut, Moon, Sun, Menu, ClipboardCheck,
  Download, Share, RefreshCw, Check,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from './Logo'
import { APP_VERSION } from '../lib/version'
import { setPrintMeta } from '../lib/print'
import { useSettings } from '../context/SettingsContext'
import { SCREENS, ROLE_LABEL } from '../lib/permissions'
import type { Screen } from '../lib/types'
import { useScrollLock } from '../lib/scrollLock'
import { clearCache } from '../lib/cache'
import { startRealtime, stopRealtime } from '../lib/realtime'
import { flushQueue, pendingCount, onQueueChange } from '../lib/offline'
import { cx } from '../lib/utils'
import { useToast } from './ui'

const ICONS: Record<string, ReactNode> = {
  dashboard: <LayoutDashboard size={20} />,
  inventory: <Package size={20} />,
  incoming: <ArrowDownToLine size={20} />,
  outgoing: <ArrowUpFromLine size={20} />,
  returns: <RotateCcw size={20} />,
  suppliers: <Truck size={20} />,
  reports: <FileBarChart size={20} />,
  settings: <SettingsIcon size={20} />,
  users: <Users size={20} />,
}

const PATHS: Record<Screen, string> = {
  dashboard: '/', inventory: '/inventory', incoming: '/incoming', outgoing: '/outgoing',
  returns: '/returns', suppliers: '/suppliers', reports: '/reports', settings: '/settings', users: '/users',
}

const NAV_KEY = 'prints_nav_open'

export function Layout({ children }: { children: ReactNode }) {
  const toast = useToast()
  const { profile, can, signOut } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const location = useLocation()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [installEvt, setInstallEvt] = useState<{ prompt: () => Promise<void> } | null>(null)
  const [iosHint, setIosHint] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [navOpen, setNavOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem(NAV_KEY)
    if (saved === '1') return true
    if (saved === '0') return false
    return typeof window !== 'undefined' && window.innerWidth >= 1024
  })

  const setNav = (v: boolean) => {
    setNavOpen(v)
    try { localStorage.setItem(NAV_KEY, v ? '1' : '0') } catch { /* ignore */ }
  }

  // on phones/tablets the drawer closes after picking a screen (not on first load,
  // so the saved preference survives a refresh)
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    if (window.innerWidth < 1024) setNavOpen(false)
  }, [location.pathname])

  // تثبيت التطبيق على الجهاز (أندرويد/كروم) + إرشاد سفاري على آيفون
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvt(e as never) }
    const onInstalled = () => { setInstalled(true); setInstallEvt(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true
  const canInstall = !installed && !standalone && (!!installEvt || isIOS)

  const doInstall = async () => {
    if (installEvt) {
      await installEvt.prompt()
      setInstallEvt(null)
    } else {
      setIosHint(true)
    }
  }

  const toggleDark = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('prints_theme', next ? 'dark' : 'light')
  }

  const items = SCREENS.filter((s) => can(s.key, 'view'))

  const company = settings?.company_name || 'جلاسبي فارما'
  const todayLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })
  const logo = settings?.logo_url

  const [confirmOut, setConfirmOut] = useState(false)
  const logout = async () => { setConfirmOut(false); await signOut(); navigate('/login') }

  // أي لوحة مفتوحة (القائمة أو تأكيد الخروج أو تنبيه التثبيت) تقفل تمرير الخلفية
  // على الشاشات الكبيرة القائمة ثابتة مفتوحة — ما تقفلش تمرير الصفحة عشانها
  const [wide, setWide] = useState<boolean>(() => typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useScrollLock((navOpen && !wide) || confirmOut || iosHint)

  // بيانات ترويسة الطباعة (اسم المخزن + المستخدم)
  useEffect(() => {
    setPrintMeta({ company, user: profile?.full_name || '', role: profile ? ROLE_LABEL[profile.role] : '' })
  }, [company, profile])

  // زر التحديث العام: نفس شكل وحركة نظام المخازن (يدور لحد ما يخلص + آخر تحديث)
  const [refreshed, setRefreshed] = useState(false)
  const [lastSync, setLastSync] = useState<string>(() => localStorage.getItem('prints_last_sync') || '')
  const [hasNew, setHasNew] = useState(false)
  const doRefresh = () => {
    if (refreshed) return
    clearCache()
    window.dispatchEvent(new Event('app:refresh'))
    setRefreshed(true)
    setHasNew(false)
    const stamp = new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })
    localStorage.setItem('prints_last_sync', stamp)
    setLastSync(stamp)
    /* الأيقونة تلف لحد ما الشاشة تخلص تحميل، وبعدها تنبيه «تم التحديث» */
    setTimeout(() => {
      setRefreshed(false)
      toast('تم التحديث')
    }, 900)
  }
  // حالة الاتصال والطابور: غير متصل / متزامن — والرفع التلقائي أول ما النت يرجع
  const [online, setOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [pending, setPending] = useState<number>(() => pendingCount())
  const [syncing, setSyncing] = useState(false)
  const [justSynced, setJustSynced] = useState(false)
  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine)
      setPending(pendingCount())
      if (navigator.onLine && pendingCount() > 0) {
        setSyncing(true)
        flushQueue().then((r) => {
          setSyncing(false)
          setPending(pendingCount())
          if (r.done) { setJustSynced(true); setTimeout(() => setJustSynced(false), 3000) }
        })
      }
    }
    const off = onQueueChange(sync)
    sync()
    return off
  }, [])
  const netLabel = !online
    ? `غير متصل${pending ? ` · ${pending} في الانتظار` : ''}`
    : syncing ? 'جاري المزامنة…' : justSynced ? 'متزامن ✓' : pending ? `${pending} في الانتظار` : ''

  // تحديث لحظي بين الأجهزة + نقطة خضراء لما يوصل جديد من جهاز تاني
  useEffect(() => {
    startRealtime()
    const onRemote = () => setHasNew(true)
    window.addEventListener('app:remote-change', onRemote)
    return () => { window.removeEventListener('app:remote-change', onRemote); stopRealtime() }
  }, [])

  const navLinks = (
    <>
      {items.map((s) => (
        <span key={s.key}>
          <NavLink to={PATHS[s.key]} end={s.key === 'dashboard'}
            className={({ isActive }) => cx(
              'flex items-center gap-3 rounded-2xl px-4 min-h-[48px] text-sm font-semibold transition',
              isActive
                ? 'bg-brand text-white shadow-md'
                : 'text-brand-800/70 hover:bg-cream-100 dark:text-cream-200/70 dark:hover:bg-[#1b2a22]'
            )}>
            {ICONS[s.key]}
            <span className="truncate">{s.label}</span>
          </NavLink>
          {s.key === 'returns' && can('returns', 'view') && (
            <NavLink to="/count" className={({ isActive }) => cx(
              'flex items-center gap-3 rounded-2xl px-4 min-h-[48px] text-sm font-semibold transition',
              isActive ? 'bg-brand text-white shadow-md' : 'text-brand-800/70 hover:bg-cream-100 dark:text-cream-200/70 dark:hover:bg-[#1b2a22]'
            )}>
              <ClipboardCheck size={20} />
              <span className="truncate">جرد المخزون</span>
            </NavLink>
          )}
        </span>
      ))}
    </>
  )

  return (
    <div className="min-h-screen bg-cream dark:bg-[#0d1512]">
      {/* ===== Sidebar (right, all sizes) ===== */}
      <aside
        className={cx(
          'fixed top-0 bottom-0 right-0 w-[280px] flex flex-col bg-white dark:bg-[#132019] shadow-2xl z-50 no-print',
          'transition-transform duration-200 ease-out will-change-transform',
          navOpen ? 'translate-x-0' : 'translate-x-full',
          'lg:translate-x-0'
        )}
        aria-hidden={!navOpen}
      >
        <div className="px-3 pt-4 pb-3 border-b border-cream-200 dark:border-[#1e2f26]">
          <div className="flex items-center gap-2.5 rounded-2xl bg-cream-100 dark:bg-[#1b2a22] border border-cream-300 dark:border-[#24382c] px-3 py-2.5">
            {logo
              ? <img src={logo} alt="logo" className="w-10 h-10 rounded-2xl object-contain bg-white shrink-0" />
              : <Logo size={40} className="rounded-2xl shadow-sm shrink-0" />}
            <div className="min-w-0 flex-1">
              <p className="font-bold text-brand-800 dark:text-cream-100 truncate">{company}</p>
              <p className="text-[11px] text-brand-700/70 dark:text-cream-300/70 truncate">نظام مخزن المطبوعات · v{APP_VERSION}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-1">{navLinks}</nav>

        <div className="p-3 border-t border-cream-200 dark:border-[#1e2f26]">
          <div className="flex items-center gap-2 px-2 py-2">
            <div className="w-9 h-9 rounded-full bg-cream-200 dark:bg-[#1b2a22] grid place-items-center text-xs font-bold text-brand-700 dark:text-cream-200">
              {(profile?.full_name || '؟').slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold truncate">{profile?.full_name}</p>
              <p className="text-[11px] text-brand-700/50 dark:text-cream-300/50">{profile ? ROLE_LABEL[profile.role] : ''}</p>
            </div>
            <button onClick={toggleDark} className="btn-ghost !min-h-[40px] !px-2.5" aria-label="الوضع الداكن">
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
          {canInstall && (
            <button onClick={doInstall} className="btn-gold w-full mb-1">
              <Download size={18} /> تثبيت على الجهاز
            </button>
          )}
          <button onClick={() => setConfirmOut(true)} className="btn-ghost w-full mt-1 text-red-600 dark:text-red-300">
            <LogOut size={18} /> تسجيل الخروج
          </button>
        </div>
      </aside>

      {navOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/40 no-print" onClick={() => setNav(false)} />
      )}

      {/* ===== Top bar (all sizes) ===== */}
      <header className={cx(
        'sticky top-0 z-30 bg-cream-50/95 dark:bg-[#0d1512]/95 backdrop-blur border-b border-cream-300 dark:border-[#1e2f26] no-print transition-[margin] duration-200 lg:mr-[280px]'
      )}>
        <div className="flex items-center gap-2 px-3 h-16">
          <button onClick={() => setNav(!navOpen)} className="btn-ghost !min-h-[44px] !px-3 shrink-0 lg:hidden" aria-label="القائمة">
            <Menu size={20} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="font-bold text-brand-800 dark:text-cream-100 truncate text-[15px] leading-tight">مخزن المطبوعات</p>
            <div className="flex items-center justify-center gap-1.5 mt-0.5 flex-wrap">
              <span className="text-[11px] font-semibold text-brand-700/80 dark:text-cream-200/70 truncate leading-tight">{todayLabel}</span>
              {lastSync && (
                <span className="text-[12px] font-extrabold text-brand-900 dark:text-cream-100 num leading-tight">· آخر تحديث {lastSync}</span>
              )}
              <span className="inline-flex items-center gap-1 leading-tight">
                <span className={cx('w-2 h-2 rounded-full',
                  !online ? 'bg-amber-500' : syncing ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500')} />
                <span className={cx('text-[11px] font-bold',
                  !online ? 'text-amber-700' : syncing ? 'text-brand-700' : 'text-emerald-700')}>
                  {netLabel || 'متزامن'}
                </span>
              </span>
              <span className="text-[11px] font-bold text-brand-700/60 dark:text-cream-200/50 num leading-tight">v{APP_VERSION}</span>
              <button onClick={doRefresh} aria-label="تحديث" title="تحديث البيانات"
                className="relative inline-grid place-items-center w-7 h-7 rounded-full text-brand-700 hover:bg-cream-200 dark:text-cream-200 dark:hover:bg-[#1b2a22] shrink-0">
                <RefreshCw size={15} className={refreshed ? 'animate-spin' : ''} />
                {hasNew && !refreshed && (
                  <span className="absolute top-0.5 end-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#132019]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ===== Bottom nav: الأساسيات فقط (موبايل/تابلت) ===== */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#132019] border-t border-cream-300 dark:border-[#1e2f26] pb-[env(safe-area-inset-bottom)] no-print">
        <div className="grid grid-cols-4">
          {items.filter((s2) => ['dashboard', 'inventory', 'incoming', 'outgoing'].includes(s2.key)).map((s2) => (
            <NavLink key={s2.key} to={PATHS[s2.key]} end={s2.key === 'dashboard'}
              className={({ isActive }) => cx(
                'flex flex-col items-center justify-center gap-1 h-[64px] text-[11px] font-bold transition',
                isActive ? 'text-brand dark:text-gold-soft' : 'text-brand-800/45 dark:text-cream-300/45'
              )}>
              {ICONS[s2.key]}
              <span>{s2.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      {/* ===== Content ===== */}
      <main className={cx(
        'px-4 lg:px-6 pt-4 lg:pt-6 pb-24 lg:pb-12 max-w-none min-w-0 min-h-[calc(100dvh-4rem)] transition-[margin] duration-200 lg:mr-[280px]'
      )}>
        {children}
      </main>

      {confirmOut && (
        <div className="fixed inset-0 z-[70] bg-black/40 grid place-items-center p-5 no-print" onClick={() => setConfirmOut(false)}>
          <div className="bg-white dark:bg-[#132019] rounded-bento p-5 w-full max-w-sm shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-2xl bg-red-50 dark:bg-red-950/40 grid place-items-center text-red-600"><LogOut size={20} /></div>
              <p className="font-bold text-lg">تسجيل الخروج؟</p>
            </div>
            <p className="text-sm text-brand-800/70 dark:text-cream-200/70">هتخرج من النظام وترجع لشاشة الدخول. أي شغل متسجل محفوظ.</p>
            <div className="flex gap-2 mt-4">
              <button onClick={logout} className="btn bg-red-600 text-white hover:bg-red-700 flex-1">خروج</button>
              <button onClick={() => setConfirmOut(false)} className="btn-ghost flex-1">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {iosHint && (
        <div className="fixed inset-0 z-[60] bg-black/40 grid place-items-center p-5 no-print" onClick={() => setIosHint(false)}>
          <div className="bg-white dark:bg-[#132019] rounded-bento p-5 w-full max-w-sm shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="font-bold text-lg mb-2">تثبيت التطبيق على الآيفون</p>
            <p className="text-sm leading-7 text-brand-800/80 dark:text-cream-200/80">
              ١. افتح الرابط في سفاري.<br />
              ٢. اضغط زر المشاركة <Share size={15} className="inline" /> تحت.<br />
              ٣. اختار «إضافة إلى الشاشة الرئيسية».<br />
              ٤. اضغط «إضافة» — هيظهر أيقونة مخزن المطبوعات مع التطبيقات.
            </p>
            <button onClick={() => setIosHint(false)} className="btn-primary w-full mt-4">تمام</button>
          </div>
        </div>
      )}

    </div>
  )
}
