// بيانات تجريبية للوضع المحلي فقط — مفيش أي بيانات مخزن حقيقية هنا
import type { LocalDB } from './types'
import { ITEM_CATEGORIES, ITEMS_DATA } from './items-data'

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2))

const CATS = ITEM_CATEGORIES
const UNITS = ['قطعة', 'كرتونة', 'بكرة', 'رول']
const SECTIONS = ['خط التغليف 1', 'خط التغليف 2', 'خط الشوكولاتة', 'قسم التعبئة']
const WASTE = ['تالف', 'طباعة خاطئة', 'عيب تصنيع', 'تلوث', 'أخرى']
const RETURNS = ['مرتجع جودة', 'مرتجع زيادة طلب', 'مرتجع خطأ في الطلب', 'أخرى']
const SUPPLIERS: [string, string, string][] = [
  ['مطابع النور', '01001234567', 'علب داخلية وخارجية'],
  ['شركة الأمل للكرتون', '01007654321', 'كراتين شحن'],
  ['مطابع الدلتا', '01112223344', 'بكر فولوباك'],
  ['المصرية للصفيح', '01223334455', 'علب صفيح'],
  ['جرافيك برنت', '01555667788', 'علب هدايا'],
  ['مطابع السلام', '01099887766', 'علب شوكولاتة'],
]

const iso = (d: Date) => d.toISOString()
const dstr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export async function hashPassword(pw: string): Promise<string> {
  const data = new TextEncoder().encode('prints::' + pw)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function buildSeed(): Promise<LocalDB> {
  const now = iso(new Date())
  const today = dstr(new Date())

  const cats = CATS.map((name, i) => ({ id: uid(), name, sort_order: i + 1, is_active: true }))
  const units = UNITS.map((name) => ({ id: uid(), name, is_active: true }))
  const sections = SECTIONS.map((name) => ({ id: uid(), name, is_active: true }))
  const waste = WASTE.map((name) => ({ id: uid(), name, is_active: true }))
  const returns = RETURNS.map((name) => ({ id: uid(), name, is_active: true }))
  const suppliers = SUPPLIERS.map(([name, phone, notes]) => ({ id: uid(), name, phone, notes, is_active: true, created_at: now }))

  const unitPiece = units[0].id
  const items = ITEMS_DATA.map(([code, barcode, name, cat, stock]) => ({
    id: uid(), code, name, barcode: barcode || null,
    category_id: cats.find((c) => c.name === cat)?.id || null,
    unit_id: unitPiece,
    min_qty: 10, image_url: null,
    // رصيد سالب في الشيت = خطأ إدخال: بيسجل صفر + ملاحظة للمراجعة
    notes: stock < 0 ? `الجرد في الشيت كان ${stock} (سالب) — سُجّل صفر للمراجعة` : null,
    is_active: true, created_at: now,
    opening_stock: stock > 0 ? stock : 0,
  }))

  const users = [
    { username: 'marwan', full_name: 'مروان', role: 'admin', phone: null as string | null },
    { username: 'amin', full_name: 'أمين المخزن', role: 'storekeeper', phone: '01000000001' },
    { username: 'mosaed', full_name: 'مساعد مروان', role: 'assistant', phone: '01000000002' },
    { username: 'viewer', full_name: 'مشاهدة', role: 'viewer', phone: '01000000003' },
  ]
  const password = await hashPassword('123456')
  const profiles = users.map((u) => ({
    id: uid(), username: u.username, full_name: u.full_name, phone: u.phone,
    role: u.role, is_active: true, sessions_revoked_at: null, created_at: now, password_hash: password,
  }))

  const settings = {
    id: 1, company_name: 'جلاسبي فارما', logo_url: null, address: null, phone: null,
    default_min_qty: 10, doc_prefix_in: 'IN', doc_prefix_out: 'OUT', doc_prefix_ret: 'RET',
    doc_prefix_waste: 'WST', doc_prefix_adj: 'ADJ', doc_start: 1001,
    theme: 'light', language: 'ar', date_format: 'dd/MM/yyyy', primary_color: '#0F5132',
    updated_at: now,
  }

  // ===== جرد افتتاحي واحد فيه كل الأرصدة =====
  const documents: Record<string, unknown>[] = []
  const lines: Record<string, unknown>[] = []
  const movements: Record<string, unknown>[] = []

  const openingId = uid()
  const openingNo = 'ADJ-1001'
  documents.push({
    id: openingId, doc_type: 'adjust', doc_no: openingNo, doc_date: today, status: 'approved',
    supplier_id: null, section_id: null, work_order: null, receiver: null, original_doc_no: null,
    reason: 'جرد افتتاحي', notes: 'جرد افتتاحي — بيانات تجريبية',
    created_by: null, created_by_name: 'مروان', approved_by: null, approved_by_name: 'مروان',
    approved_at: now, cancelled_by: null, cancelled_by_name: null, cancelled_at: null,
    cancel_reason: null, created_at: now,
  })
  let position = 0
  for (const it of items) {
    const stock = Number((it as unknown as { opening_stock: number }).opening_stock) || 0
    if (stock <= 0) continue
    lines.push({
      id: uid(), document_id: openingId, item_id: it.id, qty: stock, line_kind: 'normal',
      counted_qty: stock, notes: null, position: position++,
    })
    movements.push({
      id: uid(), document_id: openingId, item_id: it.id, qty: stock, movement_type: 'adjust',
      doc_no: openingNo, user_id: null, user_name: 'مروان', created_at: now,
    })
  }

  const audit = [{
    id: 1, user_id: null, user_name: 'مروان', action: 'import', entity: 'system', entity_id: null,
    details: { note: 'رفع جرد افتتاحي تجريبي', items: items.length },
    device: 'web', created_at: now,
  }]

  const cleanItems = items.map(({ opening_stock: _drop, ...rest }: Record<string, unknown>) => rest)

  return {
    settings, categories: cats, units, production_sections: sections, waste_reasons: waste, return_reasons: returns,
    suppliers, items: cleanItems, profiles, user_permissions: [], documents, document_lines: lines,
    stock_movements: movements, audit_log: audit, doc_counters: { adjust: 1001 },
    session: null, seeded_at: now,
  } as unknown as LocalDB
}
