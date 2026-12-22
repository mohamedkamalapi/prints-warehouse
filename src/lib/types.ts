export type Role = 'admin' | 'storekeeper' | 'assistant' | 'viewer'
export type Screen =
  | 'dashboard' | 'inventory' | 'incoming' | 'outgoing'
  | 'returns' | 'suppliers' | 'reports' | 'settings' | 'users'
export type Action = 'view' | 'add' | 'edit' | 'cancel' | 'export'
export type DocType = 'in' | 'out' | 'ret_supplier' | 'ret_production' | 'waste' | 'adjust'
export type DocStatus = 'draft' | 'approved' | 'cancelled'

export interface Profile {
  id: string
  username: string
  full_name: string
  phone: string | null
  role: Role
  is_active: boolean
  sessions_revoked_at: string | null
  created_at: string
}

export interface Permission {
  user_id: string
  screen: Screen
  can_view: boolean
  can_add: boolean
  can_edit: boolean
  can_cancel: boolean
  can_export: boolean
}

export interface Settings {
  id: number
  company_name: string
  logo_url: string | null
  address: string | null
  phone: string | null
  default_min_qty: number
  doc_prefix_in: string
  doc_prefix_out: string
  doc_prefix_ret: string
  doc_prefix_waste: string
  doc_prefix_adj: string
  doc_start: number
  theme: string
  language: string
  date_format: string
  primary_color: string
}

export interface Category { id: string; name: string; sort_order: number; is_active: boolean }
export interface Unit { id: string; name: string; is_active: boolean }
export interface Section { id: string; name: string; is_active: boolean }
export interface Reason { id: string; name: string; is_active: boolean }

export interface Supplier {
  id: string; name: string; phone: string | null; notes: string | null
  is_active: boolean; created_at: string
}

export interface Item {
  id: string; code: string; name: string; barcode: string | null
  category_id: string | null; unit_id: string | null
  min_qty: number; image_url: string | null; notes: string | null
  is_active: boolean; created_at: string
  categories?: { name: string } | null
  units?: { name: string } | null
}

export interface ItemStock { item_id: string; qty: number; last_movement_at: string | null }

export interface DocLine {
  id?: string
  item_id: string
  qty: number
  line_kind: 'normal' | 'return'
  counted_qty?: number | null
  notes?: string | null
  position?: number
  items?: { code: string; name: string; units?: { name: string } | null } | null
}

export interface Doc {
  id: string
  doc_type: DocType
  doc_no: string
  doc_date: string
  status: DocStatus
  supplier_id: string | null
  section_id: string | null
  work_order: string | null
  receiver: string | null
  original_doc_no: string | null
  reason: string | null
  notes: string | null
  created_by: string | null
  created_by_name: string | null
  approved_by_name: string | null
  approved_at: string | null
  cancelled_by_name: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  created_at: string
  suppliers?: { name: string } | null
  production_sections?: { name: string } | null
  document_lines?: DocLine[]
}

export interface Movement {
  id: string
  document_id: string | null
  item_id: string
  qty: number
  movement_type: DocType
  doc_no: string | null
  user_name: string | null
  created_at: string
  items?: { code: string; name: string } | null
}

export interface AuditEntry {
  id: number
  user_id: string | null
  user_name: string | null
  action: string
  entity: string | null
  entity_id: string | null
  details: Record<string, unknown> | null
  device: string | null
  created_at: string
}
