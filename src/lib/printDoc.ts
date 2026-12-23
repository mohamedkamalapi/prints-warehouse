/* ورقة طباعة المستند — نفس شكل ومحتوى طباعة نظام المخازن، بألوان مخزن المطبوعات */
import type { Doc } from './types'
import { DOC_LABEL, fmtDate, fmtQty, num, STATUS_LABEL } from './utils'

type Meta = { company: string; user: string; role: string; logo?: string | null }

const CSS = `
.ps2{font-family:Almarai,'Segoe UI',Arial,sans-serif;color:#0F5132;direction:rtl;background:#fff}
.ps2 *{box-sizing:border-box}
.ps2 .inv-top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:2px solid #0F5132}
.ps2 .inv-brand{display:flex;gap:10px;align-items:center}
.ps2 .inv-logo{width:44px;height:44px;border-radius:12px;background:#0F5132;color:#fff;display:grid;place-items:center;font-weight:800;font-size:18px;overflow:hidden}
.ps2 .inv-logo img{width:44px;height:44px;object-fit:contain;display:block;background:#fff}
.ps2 .inv-brand b{display:block;font-size:15px;color:#0F5132}
.ps2 .inv-brand span{display:block;font-size:11px;color:#6b7f74;margin-top:1px}
.ps2 .inv-title{text-align:end}
.ps2 .inv-title h2{margin:0 0 6px;font-size:19px;color:#0F5132}
.ps2 .inv-code{display:inline-flex;align-items:center;gap:8px;background:#EAF3EE;border:1px solid #C9E0D3;border-radius:10px;padding:5px 10px;font-size:10.5px;font-weight:700;color:#0F5132}
.ps2 .inv-code b{font-size:13.5px;color:#0B3D25}
.ps2 .inv-blocks{display:grid;gap:7px;margin:13px 0}
.ps2 .inv-block{background:#F7F5EE;border:1px solid #E6E1D2;border-radius:12px;padding:8px 6px;text-align:center;min-width:0}
.ps2 .inv-block span{display:block;font-size:10px;font-weight:700;color:#6b7f74}
.ps2 .inv-block b{display:block;font-size:12px;color:#0F5132;margin-top:3px;white-space:normal;word-break:break-word;line-height:1.5}
.ps2 .inv-block.hl{background:#0F5132;border-color:#0F5132}
.ps2 .inv-block.hl span{color:rgba(255,255,255,.92)}
.ps2 .inv-block.hl b{color:#fff}
.ps2 .inv-table{width:100%;border-collapse:collapse;font-size:11px}
.ps2 .inv-table th{background:#EAF3EE;color:#0F5132;font-size:10.5px;font-weight:800;padding:8px 6px;border:1px solid #CFE3D7;text-align:start;white-space:nowrap}
.ps2 .inv-table td{padding:7px 6px;border:1px solid #E6E1D2;vertical-align:middle;color:#1d3a2c}
.ps2 .inv-table td.nm{white-space:normal;font-weight:800;color:#0F5132}
.ps2 .inv-table tbody tr:nth-child(even) td{background:#FAF9F4}
.ps2 .inv-table thead{display:table-header-group}
.ps2 .inv-table tr{break-inside:avoid;page-break-inside:avoid}
.ps2 .c{text-align:center}
.ps2 .n{font-variant-numeric:tabular-nums}
.ps2 .inv-total{display:flex;justify-content:space-between;align-items:center;background:#0F5132;color:#fff;border-radius:12px;padding:10px 14px;margin-top:12px;font-size:12.5px;font-weight:800}
.ps2 .inv-total b{font-size:15px;color:#fff}
.ps2 .inv-note{display:flex;gap:6px;margin:10px 0 0;font-size:11px;color:#6b7f74}
.ps2 .inv-note b{color:#0F5132}
.ps2 .inv-sign{display:flex;gap:34px;margin-top:26px;font-size:10.5px;color:#6b7f74}
.ps2 .inv-sign>div{flex:1;border-top:1px dashed #C9C2AE;padding-top:7px;text-align:center}
.ps2 .inv-foot{margin-top:14px;padding-top:10px;border-top:1px dashed #DCD6C6;font-size:10px;color:#6b7f74;text-align:center}
@media print{
  .ps2 .inv-block.hl{background:#fff!important;border:1px solid #0F5132!important}
  .ps2 .inv-block.hl span{color:#374151!important}
  .ps2 .inv-block.hl b{color:#000!important}
  .ps2 .inv-total{background:#fff!important;color:#000!important;border:2px solid #0F5132!important}
  .ps2 .inv-total b{color:#000!important}
  .ps2 .inv-table th{background:#fff!important;color:#000!important;border:1px solid #0F5132!important}
  .ps2 .inv-table td{color:#000!important}
  .ps2 .inv-block{background:#fff!important;border:1px solid #C9C2AE!important}
  .ps2 .inv-block span{color:#374151!important}
  .ps2 .inv-block b{color:#000!important}
}
`

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

export function printDocSheet(doc: Doc, m: Meta) {
  const lines = (doc.document_lines || []).slice().sort((a, b) => (a.position || 0) - (b.position || 0))
  const total = lines.reduce((s, l) => s + num(l.qty), 0)
  const party = doc.suppliers?.name || doc.production_sections?.name || doc.reason || '—'
  const partyLabel = doc.doc_type === 'in' ? 'المورد' : doc.doc_type === 'out' ? 'القسم / خط الإنتاج' : 'الجهة'

  const rows = lines.map((l, i) => {
    const it = l.items as { code?: string; name?: string; barcode?: string | null; units?: { name?: string } } | undefined
    return `<tr>
      <td class="c n">${i + 1}</td>
      <td class="n">${esc(it?.code || '')}</td>
      <td class="n">${esc(it?.barcode || '—')}</td>
      <td class="nm">${esc(it?.name || '')}</td>
      <td class="c n">${fmtQty(l.qty)}</td>
      <td class="c">${esc(it?.units?.name || 'قطعة')}</td>
      <td class="c n">${l.counted_qty != null ? fmtQty(l.counted_qty) : '—'}</td>
    </tr>`
  }).join('')

  const blocks = [
    ['رقم المستند', doc.doc_no],
    [partyLabel, party],
    ['التاريخ', fmtDate(doc.doc_date)],
    ['الحالة', STATUS_LABEL[doc.status]],
    ['عدد الأصناف', String(lines.length), 'hl'],
  ]

  const html = `
  <div class="ps2">
    <div class="inv-top">
      <div class="inv-brand">
        <div class="inv-logo">${m.logo ? `<img src="${esc(m.logo)}" alt="">` : esc((m.company || 'ج').trim().slice(0, 1))}</div>
        <div><b>${esc(m.company || 'جلاسبي فارما')}</b><span>نظام مخزن المطبوعات</span></div>
      </div>
      <div class="inv-title">
        <h2>${esc(DOC_LABEL[doc.doc_type])}</h2>
        <div class="inv-code"><span>كود</span><b>${esc(doc.doc_no)}</b></div>
      </div>
    </div>

    <div class="inv-blocks" style="grid-template-columns:repeat(${blocks.length},minmax(0,1fr))">
      ${blocks.map(([k, v, hl]) => `<div class="inv-block${hl ? ' hl' : ''}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
    </div>

    ${doc.notes ? `<div class="inv-note"><span>تعليق على المستند:</span><b>${esc(doc.notes)}</b></div>` : ''}

    <table class="inv-table">
      <thead><tr>
        <th class="c">م</th><th>الكود</th><th>الباركود</th><th>الصنف</th>
        <th class="c">الكمية</th><th class="c">الوحدة</th><th class="c">الجرد</th>
      </tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="c">لا توجد أصناف</td></tr>'}</tbody>
    </table>

    <div class="inv-total"><span>الإجمالي</span><b>${fmtQty(total)}</b></div>

    <div class="inv-sign">
      <div>أمين المخزن</div>
      <div>مروان — مدير المخزن</div>
      <div>المستلم</div>
    </div>

    <div class="inv-foot">${esc(m.company || 'جلاسبي فارما')} · نظام مخزن المطبوعات — ${esc(m.user || '')} · طُبع في ${new Date().toLocaleString('ar-EG-u-nu-latn')}</div>
  </div>`

  const overlay = document.createElement('div')
  overlay.className = 'print-overlay'
  const sheet = document.createElement('div')
  sheet.className = 'print-sheet'
  sheet.innerHTML = `<style>${CSS}</style>` + html

  const actions = document.createElement('div')
  actions.className = 'print-actions'
  const printBtn = document.createElement('button')
  printBtn.className = 'pa-print'
  printBtn.textContent = 'طباعة'
  const cancel = document.createElement('button')
  cancel.className = 'pa-cancel'
  cancel.textContent = 'رجوع'
  actions.append(printBtn, cancel)
  overlay.append(sheet, actions)
  document.body.appendChild(overlay)
  document.body.classList.add('print-preview')

  const close = () => {
    document.body.classList.remove('print-mode', 'print-preview')
    overlay.remove()
  }
  cancel.onclick = close
  overlay.onclick = (e) => { if (e.target === overlay) close() }
  printBtn.onclick = () => {
    document.body.classList.add('print-mode')
    const done = () => { window.removeEventListener('afterprint', done); setTimeout(close, 300) }
    window.addEventListener('afterprint', done)
    window.print()
    setTimeout(() => { if (document.body.classList.contains('print-mode')) close() }, 60000)
  }
  printBtn.focus()
}
