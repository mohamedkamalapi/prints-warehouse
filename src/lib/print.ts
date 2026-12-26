/* طباعة منطقة محددة فقط — معاينة على الشاشة قبل الطباعة، وألوان كاملة على الورق */

type Meta = { company: string; user: string; role: string }
let meta: Meta = { company: 'جلاسبي فارما', user: '', role: '' }

export function setPrintMeta(m: Partial<Meta>) {
  meta = { ...meta, ...m }
}

const pad = (n: number) => String(n).padStart(2, '0')

function line(parent: HTMLElement, text: string) {
  const p = document.createElement('p')
  p.textContent = text
  parent.appendChild(p)
}

export function printArea(docTitle?: string) {
  const src = document.querySelector('.print-area') as HTMLElement | null
  if (!src) { window.print(); return }

  // نسخ قيم الحقول المكتوبة حتى تظهر في الطباعة
  const clone = src.cloneNode(true) as HTMLElement
  const srcInputs = src.querySelectorAll('input')
  const cloneInputs = clone.querySelectorAll('input')
  srcInputs.forEach((inp, i) => {
    const c = cloneInputs[i] as HTMLInputElement | undefined
    if (c) c.setAttribute('value', (inp as HTMLInputElement).value)
  })
  clone.querySelectorAll('button, .no-print').forEach((el) => el.remove())
  // إظهار الجداول المخفية على الشاشات الصغيرة
  clone.classList.remove('hidden')
  clone.classList.add('block')
  clone.querySelectorAll('.hidden').forEach((el) => el.classList.remove('hidden'))

  const title = docTitle || document.querySelector('main h1')?.textContent?.trim() || 'تقرير'

  const overlay = document.createElement('div')
  overlay.className = 'print-overlay'

  const sheet = document.createElement('div')
  sheet.className = 'print-sheet'

  // ===== ترويسة الورقة =====
  const head = document.createElement('div')
  head.className = 'ps-head'

  const brand = document.createElement('div')
  brand.className = 'ps-brand'
  const mark = document.createElement('div')
  mark.className = 'ps-mark'
  mark.textContent = (meta.company || 'ج').trim().slice(0, 1)
  const brandText = document.createElement('div')
  const h1 = document.createElement('p')
  h1.className = 'ps-h1'
  h1.textContent = meta.company || 'جلاسبي فارما'
  const h2 = document.createElement('p')
  h2.className = 'ps-h2'
  h2.textContent = 'نظام مخزن المطبوعات'
  brandText.append(h1, h2)
  brand.append(mark, brandText)

  const now = new Date()
  const dateStr = now.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const metaBox = document.createElement('div')
  metaBox.className = 'ps-meta'
  line(metaBox, 'المستخدم: ' + (meta.user || '—') + (meta.role ? ' — ' + meta.role : ''))
  line(metaBox, 'التاريخ: ' + dateStr + ' — ' + pad(now.getHours()) + ':' + pad(now.getMinutes()))

  head.append(brand, metaBox)

  const docLine = document.createElement('div')
  docLine.className = 'ps-doc'
  docLine.textContent = title

  const body = document.createElement('div')
  body.className = 'ps-body'
  body.appendChild(clone)

  const foot = document.createElement('div')
  foot.className = 'ps-foot'
  foot.textContent = (meta.company || 'جلاسبي فارما') + ' · نظام مخزن المطبوعات — طُبع من النظام'

  sheet.append(head, docLine, body, foot)

  // ===== أزرار المعاينة =====
  const actions = document.createElement('div')
  actions.className = 'print-actions'
  const pageInfo = document.createElement('span')
  pageInfo.className = 'pa-count'
  actions.appendChild(pageInfo)
  const printBtn = document.createElement('button')
  printBtn.className = 'pa-print'
  printBtn.textContent = 'طباعة'
  const pdfBtn = document.createElement('button')
  pdfBtn.className = 'pa-pdf'
  pdfBtn.textContent = 'PDF'
  const cancel = document.createElement('button')
  cancel.className = 'pa-cancel'
  cancel.textContent = 'إلغاء'
  actions.append(printBtn, pdfBtn, cancel)

  overlay.append(sheet, actions)
  document.body.appendChild(overlay)
  document.body.classList.add('print-preview')

  /* عدد الورقات المتوقع: ارتفاع الورقة على نسبة A4 */
  const A4 = 297 / 210
  const pages = Math.max(1, Math.ceil(sheet.scrollHeight / (Math.max(sheet.clientWidth, 1) * A4)))
  pageInfo.textContent = 'عدد الورقات: ' + pages

  const close = () => {
    document.body.classList.remove('print-mode')
    document.body.classList.remove('print-preview')
    overlay.remove()
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }

  const doPrint = () => {
    document.body.classList.add('print-mode')
    const done = () => {
      window.removeEventListener('afterprint', done)
      setTimeout(close, 300)
    }
    window.addEventListener('afterprint', done)
    window.print()
    setTimeout(() => { if (document.body.classList.contains('print-mode')) close() }, 60000)
  }

  // تنزيل نفس الورقة كملف PDF — بيتقطّع شرايح عشان مايتعلقش على الجداول الطويلة
  const doPdf = async () => {
    const label = pdfBtn.textContent
    pdfBtn.disabled = true
    pdfBtn.textContent = 'جارٍ التحضير...'
    const SLICE = 1200 /* بكسل لكل شريحة = ورقة تقريبًا */
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ])
      const totalH = Math.max(sheet.scrollHeight, 1)
      const slices = Math.max(1, Math.ceil(totalH / SLICE))
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()

      for (let i = 0; i < slices; i++) {
        pdfBtn.textContent = 'جارٍ التحضير... ' + (i + 1) + '/' + slices
        const h = Math.min(SLICE, totalH - i * SLICE)
        const canvas = await html2canvas(sheet, {
          scale: 1.5, backgroundColor: '#ffffff', useCORS: true, logging: false,
          y: i * SLICE, height: h, windowHeight: h + 40,
        } as never)
        const img = canvas.toDataURL('image/jpeg', 0.92)
        const imgW = pageW
        const imgH = (canvas.height * imgW) / canvas.width
        if (i > 0) pdf.addPage()
        pdf.addImage(img, 'JPEG', 0, 0, imgW, Math.min(imgH, pageH))
      }

      const d = new Date()
      const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
      pdf.save('مخزن-المطبوعات-' + title + '-' + stamp + '.pdf')
    } catch (err) {
      console.error(err)
      pdfBtn.textContent = 'تعذر إنشاء PDF'
      setTimeout(() => { pdfBtn.textContent = label || 'PDF'; pdfBtn.disabled = false }, 2500)
      return
    }
    pdfBtn.textContent = label || 'PDF'
    pdfBtn.disabled = false
  }

  document.addEventListener('keydown', onKey)
  pdfBtn.onclick = doPdf
  cancel.onclick = close
  printBtn.onclick = doPrint
  overlay.onclick = (e) => { if (e.target === overlay) close() }
  printBtn.focus()
}
