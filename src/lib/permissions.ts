import type { Action, Role, Screen } from './types'

export const SCREENS: { key: Screen; label: string; icon: string }[] = [
  { key: 'dashboard', label: 'لوحة التحكم', icon: 'dashboard' },
  { key: 'inventory', label: 'المخزون', icon: 'inventory' },
  { key: 'incoming', label: 'الوارد', icon: 'incoming' },
  { key: 'outgoing', label: 'الصادر', icon: 'outgoing' },
  { key: 'returns', label: 'المرتجعات والهالك', icon: 'returns' },
  { key: 'suppliers', label: 'الموردين', icon: 'suppliers' },
  { key: 'reports', label: 'التقارير', icon: 'reports' },
  { key: 'settings', label: 'الإعدادات', icon: 'settings' },
  { key: 'users', label: 'المستخدمين والصلاحيات', icon: 'users' },
]

export const ACTIONS: { key: Action; label: string }[] = [
  { key: 'view', label: 'عرض' },
  { key: 'add', label: 'إضافة' },
  { key: 'edit', label: 'تعديل' },
  { key: 'cancel', label: 'إلغاء' },
  { key: 'export', label: 'تصدير' },
]

export const ROLES: { key: Role; label: string }[] = [
  { key: 'admin', label: 'مدير' },
  { key: 'storekeeper', label: 'أمين مخزن' },
  { key: 'assistant', label: 'مساعد' },
  { key: 'viewer', label: 'مشاهدة' },
]

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'مدير',
  storekeeper: 'أمين مخزن',
  assistant: 'مساعد',
  viewer: 'مشاهدة',
}

type Matrix = Record<Screen, Record<Action, boolean>>

const empty = (): Record<Action, boolean> => ({ view: false, add: false, edit: false, cancel: false, export: false })

export function rolePreset(role: Role): Matrix {
  const m = {} as Matrix
  for (const s of SCREENS) m[s.key] = empty()
  if (role === 'admin') {
    for (const s of SCREENS) m[s.key] = { view: true, add: true, edit: true, cancel: true, export: true }
  } else if (role === 'storekeeper') {
    for (const s of SCREENS) m[s.key].view = true
    for (const k of ['inventory', 'incoming', 'outgoing', 'returns', 'suppliers'] as Screen[]) m[k].add = true
    for (const k of ['inventory', 'suppliers'] as Screen[]) m[k].edit = true
    for (const k of ['incoming', 'outgoing', 'returns'] as Screen[]) m[k].cancel = true
    for (const k of ['inventory', 'incoming', 'outgoing', 'returns', 'reports'] as Screen[]) m[k].export = true
  } else if (role === 'assistant') {
    for (const k of ['dashboard', 'inventory', 'incoming', 'outgoing'] as Screen[]) m[k].view = true
    for (const k of ['incoming', 'outgoing'] as Screen[]) { m[k].add = true; m[k].edit = true }
  } else {
    for (const k of SCREENS) if (k.key !== 'settings' && k.key !== 'users') m[k.key].view = true
  }
  return m
}
