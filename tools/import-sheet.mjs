#!/usr/bin/env node
/**
 * تجهيز شيت الجرد للرفع على مخزن المطبوعات.
 * الاستخدام:  node tools/import-sheet.mjs <ملف-الشيت.xlsx> [--start=1001] [--out=./import]
 *
 * بيقرأ الأعمدة: باركود / اسم الصنف / الجرد / الفئة (بيتعرّف على الأسماء العربية والإنجليزية)
 * وبينتج:
 *   import/items.json    ← الأصناف جاهزة (كود متسلسل + باركود زي ما هو + الاسم زي ما هو + الفئة + الجرد)
 *   import/review.xlsx   ← الصفوف اللي محتاجة مراجعة (مكرر / ناقص / بدون فئة)
 *   import/summary.json  ← أرقام سريعة
 */
import * as XLSXns from 'xlsx'
const XLSX = XLSXns.readFile ? XLSXns : XLSXns.default
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
const opt = (name, def) => {
  const a = args.find((x) => x.startsWith(`--${name}=`))
  return a ? a.split('=')[1] : def
}
if (!file) {
  console.error('لازم تحدد ملف الشيت: node tools/import-sheet.mjs sheet.xlsx')
  process.exit(1)
}
const startCode = Number(opt('start', '1001'))
const outDir = opt('out', './import')
const unitDefault = opt('unit', 'قطعة')
const minQty = Number(opt('min', '10'))

const clean = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

// أسماء الأعمدة المحتملة
const COLS = {
  barcode: ['باركود', 'الباركود', 'باركود الصنف', 'كود الباركود', 'barcode', 'bar code'],
  name: ['اسم الصنف', 'الصنف', 'الاسم', 'اسم', 'name', 'item'],
  qty: ['الجرد', 'جرد', 'الكمية', 'كمية', 'الرصيد', 'رصيد', 'qty', 'quantity', 'stock'],
  cat: ['الفئة', 'فئة', 'التصنيف', 'تصنيف', 'المجموعة', 'مجموعة', 'category', 'group'],
  unit: ['الوحدة', 'وحدة', 'unit'],
}

const wb = XLSX.readFile(file)
const sheet = wb.Sheets[wb.SheetNames[0]]
const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
if (!rows.length) { console.error('الشيت فاضي'); process.exit(1) }

// إيجاد صف العناوين (أول صف فيه اسم عمود معروف)
let headerIdx = -1
let map = {}
for (let i = 0; i < Math.min(rows.length, 15); i++) {
  const r = rows[i].map((c) => clean(c).toLowerCase())
  const found = {}
  for (const [key, names] of Object.entries(COLS)) {
    const idx = r.findIndex((c) => {
      if (key !== 'barcode' && c.includes('باركود')) return false
      return names.some((n) => c === n.toLowerCase() || (n.length > 2 && c.includes(n.toLowerCase())))
    })
    if (idx >= 0) found[key] = idx
  }
  if (found.name !== undefined && (found.qty !== undefined || found.barcode !== undefined)) {
    headerIdx = i; map = found; break
  }
}
if (headerIdx < 0) { console.error('مش لاقي صف عناوين فيه «اسم الصنف» و«الجرد»'); process.exit(1) }

const items = []
const review = []
const seenName = new Map()
const seenBarcode = new Map()
const cats = new Map()
let seq = startCode

const cell = (r, k) => (map[k] === undefined ? '' : clean(r[map[k]]))

for (let i = headerIdx + 1; i < rows.length; i++) {
  const r = rows[i]
  if (!r || r.every((c) => clean(c) === '')) continue
  const rowNo = i + 1
  const name = cell(r, 'name')
  const barcode = cell(r, 'barcode')
  const qtyRaw = cell(r, 'qty')
  const cat = cell(r, 'cat')
  const unit = cell(r, 'unit') || unitDefault

  if (!name) { review.push({ الصف: rowNo, المشكلة: 'بدون اسم صنف', الباركود: barcode, الفئة: cat, الجرد: qtyRaw }); continue }

  const qty = Number(String(qtyRaw).replace(/[,٬\s]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))
  if (qtyRaw !== '' && !Number.isFinite(qty)) {
    review.push({ الصف: rowNo, المشكلة: 'الجرد مش رقم', الصنف: name, الباركود: barcode, الجرد: qtyRaw })
    continue
  }
  if (qtyRaw === '') review.push({ الصف: rowNo, المشكلة: 'بدون جرد (هيتحط صفر)', الصنف: name, الباركود: barcode })

  if (seenName.has(name)) {
    review.push({ الصف: rowNo, المشكلة: `اسم مكرر (أول مرة في صف ${seenName.get(name)})`, الصنف: name, الباركود: barcode, الجرد: qtyRaw })
    continue
  }
  seenName.set(name, rowNo)

  if (barcode) {
    if (seenBarcode.has(barcode)) {
      review.push({ الصف: rowNo, المشكلة: `باركود مكرر (أول مرة في صف ${seenBarcode.get(barcode)})`, الصنف: name, الباركود: barcode })
    } else {
      seenBarcode.set(barcode, rowNo)
    }
  }

  if (!cat) review.push({ الصف: rowNo, المشكلة: 'بدون فئة (هيترحّل على «بدون تصنيف»)', الصنف: name, الباركود: barcode })

  const code = `P-${seq++}`
  const catName = cat || 'بدون تصنيف'
  cats.set(catName, (cats.get(catName) || 0) + 1)

  items.push({
    code,
    barcode: barcode || '',
    name,
    category: catName,
    unit,
    min_qty: minQty,
    stock: Number.isFinite(qty) ? qty : 0,
  })
}

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'items.json'), JSON.stringify(items, null, 2), 'utf8')

if (review.length) {
  const ws = XLSX.utils.json_to_sheet(review)
  const wbOut = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wbOut, ws, 'مراجعة')
  XLSX.writeFile(wbOut, join(outDir, 'review.xlsx'))
}

const summary = {
  الملف: file,
  إجمالي_الصفوف_المقروءة: rows.length - headerIdx - 1,
  أصناف_جاهزة: items.length,
  فيها_باركود: items.filter((i) => i.barcode).length,
  بدون_باركود: items.filter((i) => !i.barcode).length,
  إجمالي_الجرد: items.reduce((a, b) => a + b.stock, 0),
  فئات: Object.fromEntries(cats),
  محتاجة_مراجعة: review.length,
  أول_كود: items[0]?.code,
  آخر_كود: items[items.length - 1]?.code,
}
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8')
console.log(JSON.stringify(summary, null, 2))
