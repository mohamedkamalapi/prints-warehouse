export type Row = Record<string, any>

export interface LocalDB {
  settings: Row
  categories: Row[]
  units: Row[]
  production_sections: Row[]
  waste_reasons: Row[]
  return_reasons: Row[]
  suppliers: Row[]
  items: Row[]
  profiles: Row[]
  user_permissions: Row[]
  documents: Row[]
  document_lines: Row[]
  stock_movements: Row[]
  audit_log: Row[]
  doc_counters: Record<string, number>
  storage: Record<string, string>
  session: { user_id: string; at: string } | null
  seeded_at: string
}
