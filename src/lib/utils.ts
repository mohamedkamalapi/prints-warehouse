export const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })

export function num(v: number | string | null | undefined): number {
  const n = typeof v === 'string' ? parseFloat(v) : v ?? 0
  return Number.isFinite(n as number) ? (n as number) : 0
}

export function fmtQty(v: number | string | null | undefined): string {
  return nf.format(num(v))
}

export function fmtDate(d: string | Date | null | undefined, fmt = 'dd/MM/yyyy'): string {
  if (!d) return '—'
  const date = typeof d === 'string' ? new Date(d.length <= 10 ? d + 'T00:00:00' : d) : d
  if (isNaN(date.getTime())) return '—'
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yyyy = date.getFullYear()
  const hh = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')
  if (fmt === 'yyyy-MM-dd') return `${yyyy}-${mm}-${dd}`
  if (fmt === 'dd/MM/yyyy HH:mm') return `${dd}/${mm}/${yyyy} ${hh}:${mi}`
  return `${dd}/${mm}/${yyyy}`
}

export function fmtDateTime(d: string | null | undefined): string {
  return fmtDate(d, 'dd/MM/yyyy HH:mm')
}

export function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function daysAgoISO(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const DOC_LABEL: Record<string, string> = {
  in: 'وارد',
  out: 'صادر',
  ret_supplier: 'مرتجع للمورد',
  ret_production: 'مرتجع من الإنتاج',
  waste: 'هالك',
  adjust: 'تسوية جرد',
}

export const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة',
  approved: 'معتمد',
  cancelled: 'ملغي',
}

export const STATUS_CLASS: Record<string, string> = {
  draft: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200',
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function monthKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-')
  const names = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']
  return `${names[parseInt(m, 10) - 1]} ${y.slice(2)}`
}
