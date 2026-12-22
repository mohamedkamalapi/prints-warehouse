/* عميل بيانات محلي يحاكي واجهة Supabase (جداول + صلاحيات + RPC + Auth) — يعمل بدون إنترنت */
import { buildSeed, hashPassword } from './seed'
import type { LocalDB, Row } from './types'

const KEY = 'prints_local_db_v2'
const SESSION_KEY = 'prints_local_session_v2'
const OLD_KEYS = ['prints_local_db_v1', 'prints_local_session_v1']

type Filter = { kind: 'eq' | 'in' | 'neq' | 'gte' | 'lte'; col: string; val: any }
type Order = { col: string; asc: boolean }
type Result<T> = { data: T; error: { message: string } | null }
type Action = 'view' | 'add' | 'edit' | 'cancel' | 'export'

const SCREENS = ['dashboard', 'inventory', 'incoming', 'outgoing', 'returns', 'suppliers', 'reports', 'settings', 'users']

const REL: Record<string, Record<string, { fk: string; table: string; many?: boolean }>> = {
  items: {
    categories: { fk: 'category_id', table: 'categories' },
    units: { fk: 'unit_id', table: 'units' },
  },
  documents: {
    suppliers: { fk: 'supplier_id', table: 'suppliers' },
    production_sections: { fk: 'section_id', table: 'production_sections' },
    document_lines: { fk: 'document_id', table: 'document_lines', many: true },
  },
  document_lines: {
    items: { fk: 'item_id', table: 'items' },
    documents: { fk: 'document_id', table: 'documents' },
  },
  stock_movements: { items: { fk: 'item_id', table: 'items' } },
}

function parseSelect(sel: string): { name: string; children?: string }[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of sel) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { parts.push(cur); cur = '' } else cur += ch
  }
  if (cur.trim()) parts.push(cur)
  return parts.map((p) => {
    const m = p.trim().match(/^([\w*]+)(?:\(([\s\S]*)\))?$/)
    return m ? { name: m[1], children: m[2] } : { name: p.trim() }
  })
}

export const ROLE_PRESET: Record<string, (screen: string, action: Action) => boolean> = {
  admin: () => true,
  storekeeper: (s, a) => {
    if (a === 'view') return true
    if (a === 'add') return ['inventory', 'incoming', 'outgoing', 'returns', 'suppliers'].includes(s)
    if (a === 'edit') return ['inventory', 'suppliers'].includes(s)
    if (a === 'cancel') return ['incoming', 'outgoing', 'returns'].includes(s)
    if (a === 'export') return ['inventory', 'incoming', 'outgoing', 'returns', 'reports'].includes(s)
    return false
  },
  assistant: (s, a) => {
    if (a === 'view') return ['dashboard', 'inventory', 'incoming', 'outgoing'].includes(s)
    if (a === 'add' || a === 'edit') return ['incoming', 'outgoing'].includes(s)
    return false
  },
  viewer: (s, a) => {
    if (a === 'view') return ['dashboard', 'inventory', 'incoming', 'outgoing', 'returns', 'reports'].includes(s)
    if (a === 'export') return s === 'reports'
    return false
  },
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2))
const nowISO = () => new Date().toISOString()

export class LocalClient {
  private db: LocalDB | null = null
  private listeners: ((evt: string, session: unknown) => void)[] = []

  async ready(): Promise<LocalDB> {
    if (this.db) return this.db
    // نسخة قديمة (بيانات تجريبية) — تتشال عشان ما تختلطش بالجرد الحقيقي
    try { OLD_KEYS.forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
    const raw = localStorage.getItem(KEY)
    if (raw) {
      try { this.db = JSON.parse(raw) as LocalDB } catch { this.db = null }
    }
    if (!this.db) {
      this.db = await buildSeed()
      const saved = localStorage.getItem(SESSION_KEY)
      if (saved) { try { this.db.session = JSON.parse(saved) } catch { /* ignore */ } }
      this.persist()
    }
    return this.db
  }

  get data(): LocalDB {
    if (!this.db) throw new Error('local db not ready')
    return this.db
  }

  persist() {
    if (!this.db) return
    try { localStorage.setItem(KEY, JSON.stringify(this.db)) } catch (e) { console.error('save failed', e) }
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(this.db.session)) } catch { /* ignore */ }
  }

  reset() {
    localStorage.removeItem(KEY)
    localStorage.removeItem(SESSION_KEY)
    this.db = null
  }

  rows(table: string): Row[] {
    if (table === 'item_stock') return this.stockRows()
    if (table === 'settings') return this.data.settings ? [this.data.settings] : []
    const t = (this.data as unknown as Record<string, unknown>)[table]
    return Array.isArray(t) ? (t as Row[]) : []
  }

  setRows(table: string, rows: Row[]) {
    if (table === 'settings') {
      this.data.settings = rows[0] || this.data.settings
      return
    }
    ;(this.data as unknown as Record<string, unknown>)[table] = rows
  }

  private stockRows(): Row[] {
    const map = new Map<string, { qty: number; last: string | null }>()
    for (const it of this.data.items) map.set(it.id, { qty: 0, last: null })
    for (const m of this.data.stock_movements) {
      const cur = map.get(m.item_id) || { qty: 0, last: null }
      cur.qty += Number(m.qty) || 0
      if (!cur.last || String(m.created_at) > cur.last) cur.last = String(m.created_at)
      map.set(m.item_id, cur)
    }
    return [...map.entries()].map(([item_id, v]) => ({ item_id, qty: v.qty, last_movement_at: v.last }))
  }

  currentUser(): Row | null {
    const s = this.data.session
    if (!s) return null
    return this.data.profiles.find((p) => p.id === s.user_id && p.is_active) || null
  }

  hasPerm(screen: string, action: Action): boolean {
    const u = this.currentUser()
    if (!u) return false
    if (u.role === 'admin') return true
    const row = this.data.user_permissions.find((p) => p.user_id === u.id && p.screen === screen)
    if (row) return Boolean(row['can_' + action])
    return ROLE_PRESET[u.role]?.(screen, action) ?? false
  }

  audit(action: string, entity: string, entityId: string | null, details: Row = {}) {
    const u = this.currentUser()
    const id = this.data.audit_log.length ? Math.max(...this.data.audit_log.map((a) => Number(a.id) || 0)) + 1 : 1
    this.data.audit_log.push({
      id, user_id: u?.id || null, user_name: u?.full_name || 'النظام', action, entity,
      entity_id: entityId, details, device: String(navigator.userAgent).slice(0, 80), created_at: nowISO(),
    })
  }

  newId() { return uid() }
  nowISO() { return nowISO() }

  auth = {
    getSession: async () => {
      await this.ready()
      const u = this.currentUser()
      return { data: { session: u ? { user: { id: u.id, email: u.username + '@prints.local' }, access_token: 'local' } : null }, error: null }
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      await this.ready()
      const username = String(email).split('@')[0].toLowerCase()
      const p = this.data.profiles.find((x) => String(x.username).toLowerCase() === username)
      if (!p || !p.is_active) return { data: { user: null }, error: { message: 'Invalid login credentials' } }
      const hash = await hashPassword(password)
      if (hash !== p.password_hash) return { data: { user: null }, error: { message: 'Invalid login credentials' } }
      this.data.session = { user_id: p.id, at: nowISO() }
      this.persist()
      this.listeners.forEach((l) => l('SIGNED_IN', { user: { id: p.id } }))
      return { data: { user: { id: p.id }, session: { user: { id: p.id } } }, error: null }
    },
    signOut: async () => {
      await this.ready()
      this.data.session = null
      this.persist()
      this.listeners.forEach((l) => l('SIGNED_OUT', null))
      return { error: null }
    },
    updateUser: async ({ password }: { password: string }) => {
      await this.ready()
      const u = this.currentUser()
      if (!u) return { error: { message: 'لا يوجد مستخدم' } }
      u.password_hash = await hashPassword(password)
      this.persist()
      this.audit('change_password', 'profile', u.id)
      return { data: { user: { id: u.id } }, error: null }
    },
    onAuthStateChange: (cb: (evt: string, session: unknown) => void) => {
      this.listeners.push(cb)
      setTimeout(async () => {
        await this.ready()
        const u = this.currentUser()
        cb('INITIAL_SESSION', u ? { user: { id: u.id } } : null)
      }, 0)
      return { data: { subscription: { unsubscribe: () => { this.listeners = this.listeners.filter((l) => l !== cb) } } } }
    },
  }

  storage = {
    from: (_bucket: string) => ({
      upload: async (path: string, file: File) => {
        await this.ready()
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(String(r.result))
          r.onerror = () => reject(new Error('read error'))
          r.readAsDataURL(file)
        })
        this.data.storage[path] = dataUrl
        this.persist()
        return { data: { path }, error: null }
      },
      getPublicUrl: (path: string) => ({ data: { publicUrl: this.data.storage[path] || '' } }),
    }),
  }

  async rpc(name: string, params: Row = {}): Promise<Result<any>> {
    await this.ready()
    try {
      switch (name) {
        case 'login_email': {
          const raw = String(params.p_identifier || '').trim()
          const id = raw.toLowerCase()
          const p = this.data.profiles.find((x) => x.is_active && (String(x.username).toLowerCase() === id || x.full_name === raw))
          return { data: p ? `${p.username}@prints.local` : null, error: null }
        }
        case 'next_doc_no': return { data: this.nextDocNo(String(params.p_type)), error: null }
        case 'approve_document': return { data: this.approveDocument(String(params.p_id)), error: null }
        case 'cancel_document': return { data: this.cancelDocument(String(params.p_id), params.p_reason ?? null), error: null }
        case 'admin_create_user': return { data: await this.adminCreateUser(params), error: null }
        case 'admin_reset_password': {
          if (!this.hasPerm('users', 'edit')) throw new Error('غير مصرح')
          const p = this.data.profiles.find((x) => x.id === params.p_user)
          if (!p) throw new Error('المستخدم غير موجود')
          p.password_hash = await hashPassword(String(params.p_password))
          this.audit('reset_password', 'profile', p.id)
          this.persist()
          return { data: null, error: null }
        }
        case 'admin_revoke_sessions': {
          if (!this.hasPerm('users', 'edit')) throw new Error('غير مصرح')
          const p = this.data.profiles.find((x) => x.id === params.p_user)
          if (!p) throw new Error('المستخدم غير موجود')
          p.sessions_revoked_at = nowISO()
          this.audit('revoke_sessions', 'profile', p.id)
          this.persist()
          return { data: null, error: null }
        }
        default:
          return { data: null, error: { message: 'دالة غير معروفة: ' + name } }
      }
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : 'خطأ غير متوقع' } }
    }
  }

  private nextDocNo(type: string): string {
    const s = this.data.settings
    const prefix = type === 'in' ? s.doc_prefix_in : type === 'out' ? s.doc_prefix_out
      : type === 'waste' ? s.doc_prefix_waste : type === 'adjust' ? s.doc_prefix_adj : s.doc_prefix_ret
    const last = this.data.doc_counters[type] ?? Number(s.doc_start) - 1
    const next = Number(last) + 1
    this.data.doc_counters[type] = next
    this.persist()
    return `${prefix}-${next}`
  }

  private approveDocument(id: string): Row {
    const doc = this.data.documents.find((d) => d.id === id)
    if (!doc) throw new Error('المستند غير موجود')
    if (doc.status !== 'draft') throw new Error('المستند ليس مسودة')
    const screen = doc.doc_type === 'in' ? 'incoming' : doc.doc_type === 'out' ? 'outgoing' : 'returns'
    if (!(this.hasPerm(screen, 'add') || this.hasPerm(screen, 'edit'))) throw new Error('غير مصرح باعتماد المستند')

    const docLines = this.data.document_lines.filter((l) => l.document_id === id)
    for (const l of docLines) {
      const qty = Number(l.qty)
      const delta =
        doc.doc_type === 'in' && l.line_kind === 'normal' ? qty :
        doc.doc_type === 'in' && l.line_kind === 'return' ? -qty :
        doc.doc_type === 'ret_production' ? qty :
        doc.doc_type === 'adjust' && l.line_kind === 'normal' ? qty :
        doc.doc_type === 'adjust' && l.line_kind === 'return' ? -qty : -qty

      if (delta < 0) {
        const balance = this.data.stock_movements.filter((m) => m.item_id === l.item_id).reduce((a, m) => a + Number(m.qty), 0)
        if (balance + delta < 0) {
          const item = this.data.items.find((i) => i.id === l.item_id)
          throw new Error(`الرصيد غير كافٍ للصنف ${item?.name || ''} (المتاح ${balance})`)
        }
      }
      this.data.stock_movements.push({
        id: uid(), document_id: id, item_id: l.item_id, qty: delta, movement_type: doc.doc_type,
        doc_no: doc.doc_no, user_id: this.currentUser()?.id || null,
        user_name: this.currentUser()?.full_name || '', created_at: nowISO(),
      })
    }
    doc.status = 'approved'
    doc.approved_by_name = this.currentUser()?.full_name || ''
    doc.approved_at = nowISO()
    doc.updated_at = nowISO()
    this.audit('approve', 'document', id, { doc_no: doc.doc_no, doc_type: doc.doc_type, lines: docLines.length })
    this.persist()
    return doc
  }

  private cancelDocument(id: string, reason: string | null): Row {
    const doc = this.data.documents.find((d) => d.id === id)
    if (!doc) throw new Error('المستند غير موجود')
    if (doc.status === 'cancelled') throw new Error('المستند ملغي بالفعل')
    const screen = doc.doc_type === 'in' ? 'incoming' : doc.doc_type === 'out' ? 'outgoing' : 'returns'
    if (!this.hasPerm(screen, 'cancel')) throw new Error('غير مصرح بإلغاء المستند')

    if (doc.status === 'approved') {
      const movs = this.data.stock_movements.filter((m) => m.document_id === id && Number(m.qty) !== 0)
      for (const m of movs) {
        this.data.stock_movements.push({
          id: uid(), document_id: id, item_id: m.item_id, qty: -Number(m.qty), movement_type: doc.doc_type,
          doc_no: doc.doc_no, user_id: this.currentUser()?.id || null,
          user_name: this.currentUser()?.full_name || '', created_at: nowISO(),
        })
      }
    }
    doc.status = 'cancelled'
    doc.cancelled_by_name = this.currentUser()?.full_name || ''
    doc.cancelled_at = nowISO()
    doc.cancel_reason = reason
    doc.updated_at = nowISO()
    this.audit('cancel', 'document', id, { doc_no: doc.doc_no, reason })
    this.persist()
    return doc
  }

  private async adminCreateUser(p: Row): Promise<string> {
    if (!this.hasPerm('users', 'add')) throw new Error('غير مصرح')
    const username = String(p.p_username || '').trim().toLowerCase()
    if (!username) throw new Error('اسم الدخول مطلوب')
    if (this.data.profiles.some((x) => String(x.username).toLowerCase() === username)) throw new Error('اسم الدخول مستخدم بالفعل')
    const id = uid()
    this.data.profiles.push({
      id, username, full_name: p.p_full_name, phone: p.p_phone || null, role: p.p_role || 'viewer',
      is_active: true, sessions_revoked_at: null, created_at: nowISO(),
      password_hash: await hashPassword(String(p.p_password || '123456')),
    })
    this.applyPreset(id, String(p.p_role || 'viewer'))
    this.audit('create_user', 'profile', id, { username, role: p.p_role })
    this.persist()
    return id
  }

  applyPreset(userId: string, role: string) {
    this.data.user_permissions = this.data.user_permissions.filter((p) => p.user_id !== userId)
    for (const s of SCREENS) {
      this.data.user_permissions.push({
        user_id: userId, screen: s,
        can_view: ROLE_PRESET[role]?.(s, 'view') ?? false,
        can_add: ROLE_PRESET[role]?.(s, 'add') ?? false,
        can_edit: ROLE_PRESET[role]?.(s, 'edit') ?? false,
        can_cancel: ROLE_PRESET[role]?.(s, 'cancel') ?? false,
        can_export: ROLE_PRESET[role]?.(s, 'export') ?? false,
      })
    }
  }

  project(row: Row, sel: string | undefined, table: string): Row {
    if (!sel || sel.trim() === '*') return { ...row }
    const out: Row = {}
    for (const f of parseSelect(sel)) {
      if (f.name === '*') { Object.assign(out, row); continue }
      if (f.children !== undefined) {
        const rel = REL[table]?.[f.name]
        if (!rel) { out[f.name] = null; continue }
        if (rel.many) {
          out[f.name] = this.rows(rel.table).filter((r) => r[rel.fk] === row.id)
            .map((r) => this.project(r, f.children || '*', rel.table))
        } else {
          const target = this.rows(rel.table).find((r) => r.id === row[rel.fk])
          out[f.name] = target ? this.project(target, f.children || '*', rel.table) : null
        }
      } else {
        out[f.name] = row[f.name]
      }
    }
    return out
  }

  from(table: string) { return new Builder(this, table) }
}

export class Builder {
  private client: LocalClient
  private table: string
  private filters: Filter[] = []
  private orders: Order[] = []
  private limitN?: number
  private selectStr?: string
  private mode: 'single' | 'maybe' | null = null
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  private payload: Row | Row[] | null = null
  private conflict?: string

  constructor(client: LocalClient, table: string) {
    this.client = client
    this.table = table
  }

  select(sel = '*') { this.selectStr = sel; return this }
  insert(rows: Row | Row[]) { this.op = 'insert'; this.payload = rows; return this }
  update(row: Row) { this.op = 'update'; this.payload = row; return this }
  delete() { this.op = 'delete'; return this }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) { this.op = 'upsert'; this.payload = rows; this.conflict = opts?.onConflict; return this }

  eq(col: string, val: any) { this.filters.push({ kind: 'eq', col, val }); return this }
  neq(col: string, val: any) { this.filters.push({ kind: 'neq', col, val }); return this }
  in(col: string, val: any[]) { this.filters.push({ kind: 'in', col, val }); return this }
  gte(col: string, val: any) { this.filters.push({ kind: 'gte', col, val }); return this }
  lte(col: string, val: any) { this.filters.push({ kind: 'lte', col, val }); return this }
  order(col: string, opts?: { ascending?: boolean }) { this.orders.push({ col, asc: opts?.ascending !== false }); return this }
  limit(n: number) { this.limitN = n; return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const v = row[f.col]
      switch (f.kind) {
        case 'eq': return v === f.val
        case 'neq': return v !== f.val
        case 'in': return f.val.includes(v)
        case 'gte': return v != null && v >= f.val
        case 'lte': return v != null && v <= f.val
        default: return true
      }
    })
  }

  private async exec(): Promise<Result<any>> {
    await this.client.ready()
    let rows = this.client.rows(this.table)

    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload as Row]
      const created: Row[] = []
      for (const r of incoming) {
        if (this.table === 'items' && rows.some((x) => x.code === r.code && x.id !== r.id)) {
          return { data: null, error: { message: 'duplicate key value violates unique constraint "items_code_key"' } }
        }
        if (this.op === 'upsert' && this.conflict) {
          const keys = this.conflict.split(',').map((k) => k.trim())
          const idx = rows.findIndex((x) => keys.every((k) => x[k] === r[k]))
          if (idx >= 0) { rows[idx] = { ...rows[idx], ...r }; created.push(rows[idx]); continue }
        }
        const row: Row = { created_at: this.client.nowISO(), ...r }
        if (!row.id) row.id = this.client.newId()
        rows.push(row)
        created.push(row)
      }
      this.client.setRows(this.table, rows)
      this.client.persist()
      const data = created.map((r) => this.client.project(r, this.selectStr, this.table))
      return { data: this.mode ? (data[0] ?? null) : data, error: null }
    }

    if (this.op === 'update') {
      rows = rows.map((r) => (this.matches(r) ? { ...r, ...(this.payload as Row) } : r))
      this.client.setRows(this.table, rows)
      this.client.persist()
      return { data: [], error: null }
    }

    if (this.op === 'delete') {
      this.client.setRows(this.table, rows.filter((r) => !this.matches(r)))
      this.client.persist()
      return { data: null, error: null }
    }

    let out = rows.filter((r) => this.matches(r))
    for (const o of [...this.orders].reverse()) {
      out = [...out].sort((a, b) => {
        const av = a[o.col], bv = b[o.col]
        if (av === bv) return 0
        if (av == null) return 1
        if (bv == null) return -1
        return (av > bv ? 1 : -1) * (o.asc ? 1 : -1)
      })
    }
    if (this.limitN) out = out.slice(0, this.limitN)
    const projected = out.map((r) => this.client.project(r, this.selectStr, this.table))
    if (this.mode === 'single') {
      if (projected.length === 0) return { data: null, error: { message: 'no rows found' } }
      return { data: projected[0], error: null }
    }
    if (this.mode === 'maybe') return { data: projected[0] ?? null, error: null }
    return { data: projected, error: null }
  }

  then(onfulfilled?: ((value: Result<any>) => unknown) | null, onrejected?: ((reason: any) => unknown) | null) {
    return this.exec().then(onfulfilled as any, onrejected as any)
  }
}

export const localClient = new LocalClient()
