import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { cx } from '../lib/utils'

export interface SelectOption { value: string; label: string }

/* دروب داون مخصص — نفس شكل قوائم نظام مخزن جلاسبي */
export function Select({ value, onChange, options, placeholder = 'اختر', className, label }: {
  value: string
  onChange: (v: string) => void
  options: SelectOption[]
  placeholder?: string
  className?: string
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div ref={box} className={cx('relative', className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label={label} aria-expanded={open}
        className={cx(
          'w-full min-h-[48px] rounded-2xl border bg-white px-4 flex items-center justify-between gap-2 text-sm transition dark:bg-[#132019]',
          open ? 'border-brand ring-2 ring-brand/15' : 'border-cream-300 hover:border-brand/40 dark:border-[#24382c]'
        )}>
        <span className={cx('truncate', current ? 'text-brand-900 dark:text-cream-100' : 'text-brand-700/40 dark:text-cream-300/40')}>
          {current?.label ?? placeholder}
        </span>
        <ChevronDown size={16} className={cx('shrink-0 text-brand-700/50 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-64 overflow-auto rounded-2xl border border-cream-300 bg-white shadow-xl p-1.5 dark:bg-[#132019] dark:border-[#24382c]">
          {options.map((o) => (
            <button key={o.value} type="button"
              onClick={() => { onChange(o.value); setOpen(false) }}
              className={cx(
                'w-full flex items-center gap-2 rounded-xl px-3 min-h-[44px] text-sm text-right transition',
                o.value === value
                  ? 'bg-brand text-white font-bold'
                  : 'text-brand-800 hover:bg-cream-100 dark:text-cream-200 dark:hover:bg-[#1b2a22]'
              )}>
              <span className="flex-1 truncate">{o.label}</span>
              {o.value === value && <Check size={16} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
