import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { X, CheckCircle2, AlertTriangle, Loader2, Search, Inbox } from 'lucide-react'
import { cx } from '../lib/utils'
import { useScrollLock } from '../lib/scrollLock'

/* ---------------- Toasts ---------------- */
type Toast = { id: number; text: string; kind: 'ok' | 'err' }
const ToastCtx = createContext<{ push: (text: string, kind?: 'ok' | 'err') => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setItems((p) => [...p, { id, text, kind }])
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), 4000)
  }, [])
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-[min(92vw,420px)] no-print">
        {items.map((t) => (
          <div key={t.id} className={cx('rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg flex items-center gap-2',
            t.kind === 'ok' ? 'bg-brand text-white' : 'bg-red-600 text-white')}>
            {t.kind === 'ok' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <span className="flex-1">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastCtx)
  if (!ctx) throw new Error('useToast outside provider')
  return ctx.push
}

/* ---------------- Basics ---------------- */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('card', className)}>{children}</div>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5 no-print">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-brand-800 dark:text-cream-100">{title}</h1>
        {subtitle && <p className="text-sm text-brand-700/60 mt-1 dark:text-cream-300/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (open) document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [open, onClose])
  useScrollLock(open)

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 p-0 md:p-6 no-print" onClick={onClose}>
      <div
        className={cx('bg-cream-100 dark:bg-[#0f1a14] w-full rounded-t-bento md:rounded-bento shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain',
          wide ? 'md:max-w-4xl' : 'md:max-w-lg')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-cream-100 dark:bg-[#0f1a14] px-5 py-4 flex items-center justify-between border-b border-cream-300 dark:border-[#1e2f26] z-10">
          <h3 className="font-bold text-lg text-brand-800 dark:text-cream-100">{title}</h3>
          <button onClick={onClose} className="btn-ghost !min-h-[40px] !px-3" aria-label="إغلاق"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-brand-700/50 mt-1 dark:text-cream-300/50">{hint}</p>}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative flex-1 min-w-[180px]">
      <Search size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
      <input className="input pr-11" value={value} placeholder={placeholder || 'بحث بالكود أو الاسم'}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function EmptyState({ text, sub }: { text: string; sub?: string }) {
  return (
    <div className="text-center py-14 text-brand-700/50 dark:text-cream-300/50">
      <Inbox size={44} className="mx-auto mb-3 opacity-50" />
      <p className="font-semibold">{text}</p>
      {sub && <p className="text-xs mt-1">{sub}</p>}
    </div>
  )
}

export function Loading({ text }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-brand-700/60">
      <Loader2 className="animate-spin" size={20} />
      <span className="text-sm font-semibold">{text || 'جارٍ التحميل...'}</span>
    </div>
  )
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('chip', className)}>{children}</span>
}

export function Confirm({ open, title, text, onCancel, onConfirm, danger }: {
  open: boolean; title: string; text: string; onCancel: () => void; onConfirm: () => void; danger?: boolean
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-brand-800/80 dark:text-cream-200/80 mb-5 leading-7">{text}</p>
      <div className="flex gap-2 justify-end">
        <button className="btn-ghost" onClick={onCancel}>رجوع</button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>تأكيد</button>
      </div>
    </Modal>
  )
}
